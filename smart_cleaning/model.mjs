import {randomUUID} from 'node:crypto'

export const modes = ['vacuum', 'mop', 'both', 'vacuumThenMop', 'quick', 'quiet', 'lowEnergy', 'autoMop']
export const defaults = {
  resumeAfterError:false,
  vacuum:'', modeEntity:'', vacuumOption:'', mopOption:'', bothOption:'', vacuumThenMopOption:'',
  enabled:false, start:'08:00', end:'21:00', cooldown:3, timeout:90,
  forceQuiet:false, suctionEntity:'', allowRobotSuction:false, quietEnabled:false, quietStart:'19:00', quietEnd:'08:00', quietSuction:0,
}
export const roomDefaults = {
  name:'', icon:'room', segment:null, sensors:'', door:'', enabled:false, mode:'vacuum', priority:50,
  passes:null, suction:null, water:null,
  activity:15, vacant:10, interval:24, ignoreShortPresence:false, shortPresenceSeconds:60,
}
export const minute = 60_000
export const ready = new Set(['docked','idle'])

export function blank() {
  return {settings:{...defaults}, rooms:[], activity:{}, queue:[], active:null, history:[], logs:[], dockedAt:0}
}

let clockZone, clockFormat
export function inWindow(now, zone, start, end) {
  if (!clockFormat || clockZone !== zone) {
    clockFormat = new Intl.DateTimeFormat('en-GB',{timeZone:zone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
    clockZone = zone
  }
  const time = clockFormat.format(now)
  return start === end || (start < end ? time >= start && time < end : time >= start || time < end)
}

export function quietLimit(job,settings,now,zone) {
  if (['mop','autoMop'].includes(job.mode) || job.useRobotSuction) return null
  if (settings.forceQuiet) return 0
  return settings.quietEnabled && inWindow(now,zone,settings.quietStart,settings.quietEnd) ? settings.quietSuction : null
}

export function dreameProfiles(options) {
  const values = new Map((Array.isArray(options) ? options : [])
    .filter(option=>typeof option==='string').map(option=>[option.trim().toLowerCase().replace(/[_-]+/g,' '),option]))
  if (!['auto','quiet','deep clean'].every(key=>values.has(key))) return {}
  return {vacuum:values.get('quiet'),both:values.get('auto'),vacuumThenMop:values.get('deep clean'),
    quick:values.get('quick'),quiet:values.get('quiet'),
    lowEnergy:values.get('low energy') ?? values.get('low power'),autoMop:values.get('automop')}
}

export function resolveCleaningProfile(options,mode,configured,limit) {
  const profiles=dreameProfiles(options)
  const quietOption=limit === 0
    ? mode==='vacuum' ? profiles.quiet : ['both','quick'].includes(mode) ? profiles.lowEnergy : undefined
    : undefined
  const option=quietOption ?? (configured || profiles[mode])
  return {option, usesQuietProfile:Boolean(option && [profiles.quiet,profiles.lowEnergy].includes(option))}
}

export function nativeSuctionControl(states, vacuum, configured, level) {
  const aliases=[['quiet','silent','cichy','cicha','leise','low'],['standard','medium','normal','standardowa'],['strong','high','mocna'],['turbo','max']][level]
  const robot=states.get(vacuum)
  const selectId=configured || 'select.'+vacuum.split('.')[1]+'_suction_level'
  const select=states.get(selectId)
  const controls=configured ? [] : [{domain:'vacuum',id:vacuum,levels:robot?.attributes?.fan_speed_list,value:robot?.attributes?.fan_speed}]
  controls.unshift({domain:'select',id:selectId,levels:select?.attributes?.options,value:select?.state})
  for (const {domain,id,levels,value} of controls) {
    if (!Array.isArray(levels) || !levels.includes(value)) continue
    const option=aliases.map(alias=>levels.find(level=>String(level).toLowerCase().trim()===alias)).find(Boolean)
    if (option) return {vacuum,domain,id,previous:value,option}
  }
}

export function associatedSuctionEntity(registry,vacuum) {
  const device=registry.find(entry=>entry.entity_id===vacuum)?.device_id
  if (!device) return ''
  const entries=registry.filter(entry=>entry.device_id===device && entry.entity_id?.startsWith('select.') &&
    /(?:^|_)(?:suction(?:_level|_power)?|fan_speed)$/.test(entry.translation_key || entry.entity_id.split('.')[1]))
  return entries.length===1 ? entries[0].entity_id : ''
}

export function segmentServiceData(job, settings, now, zone) {
  const payload = {entity_id:job.vacuum,segments:[job.segment]}
  if (job.passes != null) payload.repeats = job.passes
  if (!['vacuum','quiet','autoMop'].includes(job.mode) && job.water != null) payload.water_volume = job.water
  if (!job.useRobotSuction && !['mop','autoMop'].includes(job.mode) && job.suction != null) payload.suction_level = job.suction
  const limit=quietLimit(job,settings,now,zone)
  if (limit != null) payload.suction_level = Math.min(payload.suction_level ?? limit,limit)
  return payload
}

export function entitiesFor(room) {
  return [...new Set(room.sensors.split(/[\s,]+/).filter(Boolean))]
}

export function presence(room, states) {
  const values = entitiesFor(room).map(id => states.get(id)?.state)
  if (values.includes('on')) return 'occupied'
  if (values.length && values.every(value => value === 'off')) return 'vacant'
  return 'unknown'
}

export function doorOpen(room,states) {
  return !room.door || states.get(room.door)?.state === 'on'
}

function shortPresenceLimit(room) {
  return (room.shortPresenceSeconds ?? roomDefaults.shortPresenceSeconds)*1000
}

export function automationPresence(room,states,observed,now) {
  const occupancy = presence(room,states)
  if (occupancy === 'occupied' && room.ignoreShortPresence && observed?.occupancy === 'occupied' &&
      observed.occupiedAt && now-observed.occupiedAt < shortPresenceLimit(room)) return 'vacant'
  return occupancy
}

export function roomProgress(room, observed, now) {
  const meter = (elapsed,target) => ({elapsed:Math.min(Math.max(0,elapsed),target),target})
  return {
    activity:meter(observed?.ms ?? 0,room.activity*minute),
    vacancy:meter(observed?.vacantAt ? now-observed.vacantAt : 0,room.vacant*minute),
    interval:meter(observed?.lastAttempt ? now-observed.lastAttempt : room.interval*60*minute,room.interval*60*minute),
  }
}

export function roomPaused(room,now) {
  return room.pausedUntil === -1 || room.pausedUntil > now
}

export function rule(data, room, states, now, zone) {
  const observed = data.activity[room.id]
  const progress = roomProgress(room,observed,now)
  if (roomPaused(room,now)) return {reason:'Room automation paused'}
  if (!data.settings.enabled || !room.enabled) return {reason:'Automation disabled'}
  if (room.segment === null) return {reason:'Set a Dreame segment ID'}
  if (!doorOpen(room,states)) return {reason:'Waiting for the door to open'}
  if (!inWindow(now,zone,data.settings.start,data.settings.end)) return {reason:'Outside cleaning hours'}
  const occupancy = automationPresence(room,states,observed,now)
  if (occupancy !== 'vacant') return {reason:occupancy === 'occupied' ? 'Motion or presence detected' : 'Presence data unavailable'}
  if (!observed?.vacantAt || progress.vacancy.elapsed < progress.vacancy.target) return {reason:'Waiting for the room to stay empty'}
  if (progress.activity.elapsed < progress.activity.target) return {reason:'Waiting for more room use'}
  if (progress.interval.elapsed < progress.interval.target) return {reason:'Minimum interval between attempts'}
  return {reason:'Ready', score:room.priority*1000 + Math.min(999,Math.floor(observed.ms/minute))}
}

export function resumeObservation(data,states,now) {
  for (const room of data.rooms) {
    const occupancy = presence(room,states)
    const stats = data.activity[room.id] ??= {ms:0,lastAttempt:0}
    let vacantAt = 0
    if (occupancy === 'vacant') {
      vacantAt = now
      if (stats.since > 0) {
        const changes = entitiesFor(room).map(id => Date.parse(states.get(id)?.last_changed))
        if (changes.every(time=>Number.isFinite(time) && time<=now)) {
          const lastChange = Math.max(...changes)
          if (stats.occupancy === 'vacant' && stats.vacantAt && lastChange <= stats.since) {
            vacantAt = stats.vacantAt
          } else if (lastChange > stats.since) {
            vacantAt = lastChange
          }
        }
      }
    }
    // A snapshot proves vacancy since the last off transition, but not how long someone was present offline.
    Object.assign(stats,{occupancy,vacantAt,since:now,occupiedAt:0})
  }
}

export function observe(data, states, now) {
  for (const room of data.rooms) {
    const occupancy = presence(room,states)
    const stats = data.activity[room.id] ??= {ms:0,vacantAt:0,lastAttempt:0}
    if (stats.occupancy === 'occupied' && stats.since) stats.ms += Math.max(0,now-stats.since)
    if (occupancy !== stats.occupancy && occupancy === 'occupied') stats.occupiedAt = now
    const short = room.ignoreShortPresence && stats.occupiedAt && now-stats.occupiedAt < shortPresenceLimit(room)
    if (occupancy === 'unknown' || (occupancy === 'occupied' && !short)) stats.vacantAt = 0
    if (occupancy === 'vacant' && stats.occupancy !== 'vacant') {
      if (!short) stats.vacantAt = now
      else stats.vacantAt ||= now
    }
    if (occupancy !== 'occupied') stats.occupiedAt = 0
    stats.since = now
    stats.occupancy = occupancy
  }
}

export function makeJob(room, mode, source, vacuum, now) {
  return {id:randomUUID(),roomId:room.id,name:room.name,segment:room.segment,segmentMap:room.segmentMap ?? '',passes:room.passes,suction:room.suction,water:room.water,mode,source,vacuum,queuedAt:now}
}

export function jobRooms(job) {
  return job?.members ?? (job ? [job] : [])
}

export function takeQueuedJob(queue) {
  const first=queue.shift()
  if (!first?.batchId) return first
  const members=[first]
  while (queue[0]?.batchId===first.batchId && ['mode','vacuum','segmentMap','passes','suction','water','useRobotSuction']
    .every(key=>(queue[0][key] ?? null)===(first[key] ?? null)) &&
    !members.some(member=>member.roomId===queue[0].roomId)) {
    members.push(queue.shift())
  }
  return members.length===1 ? first : {...first,members,name:members.map(member=>member.name).join(' → ')}
}

export function log(data, message, detail = '', level = 'info', now = Date.now()) {
  data.logs.unshift({at:now,level,message,detail})
  data.logs.length = Math.min(400,data.logs.length)
}

export function finish(data, outcome, reason, now, skipped = []) {
  const job = data.active
  data.active = null
  const duration = (job.runningMs || 0) + (job.runningAt ? Math.max(0,now-job.runningAt) : 0)
  const {members,...group}=job
  const records=jobRooms(job).map(member=>{
    const missed=outcome==='completed' && skipped.includes(member.segment)
    return {...group,id:member.id,roomId:member.roomId,name:member.name,segment:member.segment,
      outcome:missed?'partial':outcome,reason:missed?'Dreame skipped this segment':reason,finishedAt:now,
      duration:members?0:duration,...(members?{batchDuration:duration}:{})}
  })
  data.history.unshift(...records)
  data.history.length = Math.min(3000,data.history.length)
  for (const record of records) {
    if (record.outcome === 'completed') {
      if (data.completedCounts) data.completedCounts[job.vacuum] = (data.completedCounts[job.vacuum] ?? 0)+1
      const activity = data.activity[record.roomId]
      if (activity) activity.ms = 0
    }
    log(data,record.outcome,record.name + ' · ' + record.reason,record.outcome === 'completed' ? 'info' : 'warn',now)
  }
  return records[0]
}

export function progress(data, state, now) {
  const job = data.active
  if (!job?.segmentRequested) return
  if (state === 'cleaning') {
    if (job.errorAt) {
      job.errorAt = 0
      job.reportedFault = false
      log(data,'Cleaning resumed after robot error',job.name,'info',now)
    }
    job.startedAt ||= now
    job.runningAt ||= now
    job.stoppedAt = 0
    job.paused = false
  } else {
    if (job.runningAt) job.runningMs = (job.runningMs || 0) + Math.max(0,now-job.runningAt)
    job.runningAt = 0
    if (job.startedAt && state === 'paused') job.paused = true
    if (job.startedAt && (!state || ['unknown','unavailable'].includes(state))) job.observationGap = true
    if (state === 'error') {
      job.errorAt ||= now
      job.reportedFault = true
    }
    if (ready.has(state) && (job.startedAt || job.errorAt)) job.stoppedAt ||= now
    else job.stoppedAt = 0
  }
}

export function vacuumInterrupted(job,event) {
  if (!job?.segmentRequested || event.domain !== 'vacuum' ||
      !['stop','return_to_base'].includes(event.service)) return false
  const ids = event.service_data?.entity_id
  return ids === job.vacuum || ids === 'all' || (Array.isArray(ids) && ids.includes(job.vacuum))
}

export function canResumeAfterError(job,state,settings,now) {
  return Boolean(settings.resumeAfterError && job?.startedAt && job.errorAt && !job.stopRequested &&
    !job.resumeAttemptedAt && !job.observationGap && state === 'paused' && now-job.sentAt < settings.timeout*minute)
}

export function settleStoppedJob(data,now) {
  const job = data.active
  if (!job?.stoppedAt || now-job.stoppedAt < minute) return false
  const end = job.stoppedAt
  if (job.stopRequested) {
    finish(data,'partial','Cleaning was interrupted',end)
  } else if (job.reportedFault) {
    finish(data,job.startedAt?'partial':'failed',job.operationalFaultLabel ?? 'Robot reported an error',end)
  } else if (job.paused) {
    finish(data,'partial','Cleaning was interrupted',end)
  } else if (job.startedAt && !job.members && !job.observationGap && job.runningMs >= 3*minute) {
    const matching = data.history.filter(entry => entry.vacuum === job.vacuum &&
      entry.roomId === job.roomId && entry.mode === job.mode)
    job.priorAverage = statistics(matching)[0]?.average || undefined
    finish(data,'completed','Completion inferred from cleaning time and robot status',end)
  } else {
    finish(data,'unverified','Robot stopped without a completion event',end)
  }
  return true
}

export function completion(data, event, now) {
  const job = data.active
  if (!job?.segmentRequested || event.entity_id !== job.vacuum || typeof event.completed !== 'boolean') return
  const segments=jobRooms(job).map(room=>room.segment)
  if (event.completed && Array.isArray(event.active_segments) && event.active_segments.length &&
      (event.active_segments.length !== segments.length || !segments.every(id=>event.active_segments.some(value=>Number(value)===id)))) {
    finish(data,'unverified','Dreame reported a different selection',now)
    return
  }
  if (event.completed) {
    if (!job.startedAt && !job.accepted && !event.active_segments?.length) return
    if (Number.isFinite(event.cleaning_time) && event.cleaning_time > 0) {
      job.runningMs = event.cleaning_time*minute
      job.runningAt = 0
    }
    if (job.stopRequested) finish(data,'partial','Return to dock requested before completion',now)
    else finish(data,'completed','Dreame completion event',now,
      Array.isArray(event.skipped_segments) ? event.skipped_segments.map(Number) : [])
  }
}

export function canConfirmCleaning(job) {
  return job?.outcome === 'unverified' && job.startedAt > 0 &&
    job.reason === 'Robot stopped without a completion event'
}

export function confirmCleaning(data, id, mode, now) {
  const job = data.history.find(entry => entry.id === id)
  if (!canConfirmCleaning(job) || !['vacuum','mop','both'].includes(mode)) {
    throw new Error('This cleaning result cannot be confirmed')
  }
  Object.assign(job,{requestedMode:job.mode,originalReason:job.reason,confirmedAt:now,
    mode,outcome:'completed',reason:'Confirmed in history'})
  data.completedCounts ??= {}
  data.completedCounts[job.vacuum] = (data.completedCounts[job.vacuum] ?? 0)+1
  log(data,'Confirmed in history',job.name,'info',now)
}

const feedbackOptions = ['needed','tooFrequent']
const ratingPeriod = 24 * 60 * minute
const feedbackPeriod = 90 * ratingPeriod

export function canRateCleaning(job,now) {
  return job?.outcome === 'completed' && Number.isFinite(job.finishedAt) &&
    now >= job.finishedAt && now - job.finishedAt < ratingPeriod
}

export function rateCleaning(data,id,rating,now=Date.now()) {
  const job = data.history.find(entry => entry.id === id)
  if (job?.outcome !== 'completed') throw new Error('Only completed cleanings can be rated')
  if (!canRateCleaning(job,now)) throw new Error('Ratings can only be changed within 24 hours of completion')
  if (rating === null) delete job.rating
  else if (feedbackOptions.includes(rating)) job.rating = rating
  else throw new Error('Invalid cleaning rating')
}

function planningSuggestion(key,current,max,samples) {
  const known = samples.filter(sample => Number.isFinite(sample[key]))
  const needed = known.filter(sample => sample.rating === 'needed')
  const excess = known.filter(sample => sample.rating === 'tooFrequent' && sample[key] >= current)
  if (!needed.length || excess.length < 2) return
  const limit = Math.min(max,current + Math.max(1,Math.ceil(current / 4)),
    ...needed.map(sample => Math.floor(sample[key])))
  // The smallest integer threshold that would have delayed two unwanted runs.
  const sorted = excess.map(sample => sample[key]).sort((a,b) => a-b)
  const proposed = Math.floor(sorted[1]) + 1
  if (proposed > limit) return
  return {key,current,proposed,delayed:sorted.filter(value => value < proposed).length,
    kept:needed.length,measured:known.length}
}

export function cleaningPlanning(rooms,history,vacuum,now) {
  const byRoom = new Map(rooms.map(room => [room.id,[]]))
  for (const job of history) {
    if (job.vacuum === vacuum) byRoom.get(job.roomId)?.push(job)
  }
  return rooms.map(room => {
    const jobs = byRoom.get(room.id).sort((a,b) => (a.sentAt ?? a.finishedAt) - (b.sentAt ?? b.finishedAt))
    const counts = {needed:0,tooFrequent:0}
    const samples = []
    jobs.forEach((job,index) => {
      if (job.outcome !== 'completed' || !feedbackOptions.includes(job.rating) ||
          !(job.finishedAt >= now - feedbackPeriod && job.finishedAt <= now)) return
      counts[job.rating]++
      if (job.source !== 'auto' || (job.requestedMode ?? job.mode) !== room.mode) return
      const previous = jobs[index - 1]
      // Older records lack an interval snapshot. Use a previous completed attempt
      // when both dispatch timestamps are available.
      const legacyHours = previous?.outcome === 'completed' && job.sentAt > previous.sentAt
        ? (job.sentAt - previous.sentAt) / (60 * minute) : undefined
      samples.push({rating:job.rating,interval:job.planning ? job.planning.interval : legacyHours,
        activity:job.planning?.activity})
    })
    return {roomId:room.id,name:room.name,counts,automatic:samples.length,suggestions:[
      planningSuggestion('interval',room.interval,720,samples),
      planningSuggestion('activity',room.activity,1440,samples),
    ].filter(Boolean)}
  })
}

export function applyCleaningSuggestion(data,{id,key,current,proposed},now) {
  const room = data.rooms.find(room => room.id === id)
  const next = room && cleaningPlanning([room],data.history,data.settings.vacuum,now)[0].suggestions
    .find(item => item.key === key && item.current === current && item.proposed === proposed)
  if (!next) throw new Error('The planning suggestion changed. Refresh and try again.')
  room[key] = next.proposed
  log(data,'Room saved',room.name,'info',now)
}

export function jobEstimate(job, stats) {
  const averages = jobRooms(job).map(room =>
    stats.find(row => row.roomId === room.roomId && row.mode === job.mode)?.average ?? 0)
  return averages.every(average => average > 0) ? averages.reduce((total, average) => total + average,0) : 0
}

export function roomCleaningHistory(history, now, zone) {
  const format = new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'})
  const today = format.format(now)
  const rooms = new Map()
  for (const job of history) {
    if (job.outcome !== 'completed') continue
    const room=rooms.get(job.roomId) ?? {cleanedToday:0,lastCleaning:0,lastVacuum:0,lastMop:0}
    room.lastCleaning=Math.max(room.lastCleaning,job.finishedAt)
    if (!['mop','autoMop'].includes(job.mode)) room.lastVacuum=Math.max(room.lastVacuum,job.finishedAt)
    if (!['vacuum','quiet','autoMop'].includes(job.mode)) room.lastMop=Math.max(room.lastMop,job.finishedAt)
    if (now-job.finishedAt <= 26*60*minute && format.format(job.finishedAt) === today) room.cleanedToday++
    rooms.set(job.roomId,room)
  }
  return rooms
}

export function statistics(history) {
  const result = new Map()
  for (const job of history) {
    const key = job.roomId + '/' + job.mode
    const row = result.get(key) ?? {roomId:job.roomId,name:job.name,mode:job.mode,completed:0,partial:0,unverified:0,failed:0,ms:0,samples:0}
    row[job.outcome]++
    if (job.outcome === 'completed' && job.duration > 0) {
      row.ms += job.duration
      row.samples++
    }
    result.set(key,row)
  }
  return [...result.values()].map(row => ({...row,average:row.samples ? row.ms/row.samples : 0}))
}

export function dreameMap(entity) {
  const unknown = {segments:[],known:false,key:'',name:''}
  if (!entity || ['unknown','unavailable'].includes(entity.state)) return unknown
  const {rooms,selected_map:name,selected_map_id:id,maps} = entity.attributes ?? {}
  const entries = rooms && typeof rooms === 'object' && !Array.isArray(rooms) ? Object.keys(rooms) : []
  const active = Array.isArray(maps) && id != null ? maps.find(map => String(map.id) === String(id)) : undefined
  const selected = [name,active?.name,active?.custom_name,id == null ? null : String(id)]
    .find(key => key != null && entries.includes(key))
  const flat = entries.length && entries.every(key => /^\d+$/.test(key)) && entries.every(key => !Array.isArray(rooms[key]))
  const key = selected ?? (!name && id == null && !flat && entries.length===1 ? entries[0] : undefined)
  const source = Array.isArray(rooms) || flat ? rooms : key !== undefined ? rooms[key] : undefined
  if (!source || typeof source !== 'object') return unknown
  const list = Array.isArray(source) ? source : Object.entries(source).map(([id,value]) =>
    typeof value === 'string' ? {id,name:value} : {id,...value})
  const segments = list.map(room => ({id:Number(room?.id ?? room?.segment_id),name:String(room?.name ?? room?.room_name ?? '').slice(0,120)}))
    .filter(room => Number.isInteger(room.id) && room.id>=1 && room.id<=255)
  if (list.length && !segments.length) return unknown
  return {segments,known:true,key:id != null ? 'id:'+id : key != null ? 'name:'+key : '',name:name || key || ''}
}

export function segmentProblem(room, map) {
  if (room.segment == null) return 'Set a Dreame segment ID'
  if (room.segmentMap && !map.known) return 'Waiting for the Dreame map'
  if (room.segmentMap && map.key && room.segmentMap !== map.key) return 'Select a segment on the current Dreame map'
  if (map.known && !map.segments.some(segment => segment.id === room.segment)) return 'Segment missing from Dreame — select again'
  return ''
}

export function estimateRoute(data, stats, map, now, zone, connected, robotReady, blockedDock, states) {
  const active = data.active
  const allowed = data.queue.filter(job => {
    const room = data.rooms.find(room => room.id === job.roomId)
    return room?.segment === job.segment && (room.segmentMap ?? '') === (job.segmentMap ?? '') && !segmentProblem(room,map)
  })
  const included = new Set([...jobRooms(active),...allowed].map(job=>job.roomId))
  const candidates = connected ? data.rooms.filter(room => !included.has(room.id) && !segmentProblem(room,map))
    .map(room=>({room,score:rule(data,room,states,now,zone).score}))
    .filter(row=>row.score!==undefined).sort((a,b)=>b.score-a.score)
    .map(({room})=>({roomId:room.id,name:room.name,mode:room.mode,provisional:true})) : []
  const activeJobs=jobRooms(active)
  const jobs = [...activeJobs,...allowed,...candidates]
  let finish = !active?.members && connected && (robotReady || active?.runningAt) ? Math.max(now,blockedDock) : null
  const visits = jobs.map((job,index)=>{
    const estimated = stats.find(row=>row.roomId===job.roomId && row.mode===job.mode)?.average ?? 0
    const elapsed = job===active ? (job.runningMs ?? 0)+(job.runningAt?Math.max(0,now-job.runningAt):0) : 0
    if (!estimated || elapsed>=estimated) finish=null
    const preparation = job === active ? 0 : 2.5*minute
    if (finish !== null) finish += estimated-elapsed+preparation+(index ? data.settings.cooldown*minute : 0)
    return {roomId:job.roomId,name:job.name,mode:job.mode,active:activeJobs.includes(job),provisional:job.provisional,estimated,finish}
  })
  return {visits,finish:visits.length ? finish : null}
}

const faultLabels = new Map([
  [10,'Clean water empty'],[107,'Clean water empty'],[213,'Clean water empty'],
  [86,'Dirty water tank full'],[214,'Dirty water tank full'],
  [11,'Dust bin or bag full'],[101,'Dust bin or bag full'],[104,'Dust bin or bag full'],[121,'Dust bin or bag full'],
  [12,'Brush fault'],[13,'Brush fault'],[51,'Filter blocked'],[80,'Robot stuck'],[81,'Robot stuck'],
])

const operationalFaults = new Map([
  ['water_tank_empty','Clean water empty'],
  ['clean_water_tank_empty','Clean water empty'],
  ['dirty_water_tank_full','Dirty water tank full'],
  ['water_tank_missing','Clean water tank not installed'],
])

export function operationalFault(state) {
  const key = typeof state === 'string' ? state.trim().toLowerCase().replace(/ +/g,'_') : ''
  if (['','no_error','none','unknown','unavailable','0'].includes(key)) return null
  return {key,label:operationalFaults.get(key) ?? state}
}

export function recordFault(data, event, now) {
  const {entity_id:vacuum,code} = event
  const detail = event.error ?? event.warning ?? event.low_water ?? ''
  const numeric = code == null ? null : Number(code)
  if (numeric === 0 || numeric === -1 || (!Number.isInteger(numeric) && !detail)) return
  const waterLabel = [2,3,4,5].includes(numeric) ? 'Clean water empty' : numeric===6 ? 'Clean water tank not installed' : undefined
  const category = operationalFaults.get(event.operationalKey) ??
    (event.low_water !== undefined ? waterLabel : faultLabels.get(numeric))
  const label = category ?? (detail || 'Robot reported an error')
  const id = category ?? (event.low_water === undefined ? String(code ?? event.operationalKey ?? detail) : 'low_water:'+String(code ?? detail))
  const job = data.active
  const marked = job?.vacuum === vacuum && job.segmentRequested && !job.reportedFault
  if (marked) job.reportedFault = true
  const prior = data.faults.find(item=>item.vacuum===vacuum && item.id===id)
  const count = data.completedCounts[vacuum] ?? 0
  if (prior && now-prior.at < 30_000 && prior.completed===count) return marked || undefined
  data.faults.unshift({vacuum,id,label,detail,code,at:now,completed:count})
  data.faults.length = Math.min(1000,data.faults.length)
  log(data,label,detail || String(code ?? ''),'warn',now)
  return true
}

export function faultStatistics(faults,vacuum) {
  const groups = new Map()
  for (const issue of faults) {
    if (issue.vacuum !== vacuum) continue
    const group=groups.get(issue.id) ?? {label:issue.label,count:0,latest:issue.at,latestCount:issue.completed,oldest:issue.at,oldestCount:issue.completed}
    group.count++
    group.oldest=issue.at
    group.oldestCount=issue.completed
    groups.set(issue.id,group)
  }
  return [...groups.values()].map(group=>({...group,
    averageTime:group.count>1 ? (group.latest-group.oldest)/(group.count-1) : null,
    averageJobs:group.count>1 ? (group.latestCount-group.oldestCount)/(group.count-1) : null,
  }))
}

export function mappedCleaningArea(mapping, map, segment) {
  const index = /^index:(\d+)$/.exec(map.key)?.[1]
  const segmentId = index ? index+'_'+segment : String(segment)
  const areas = Object.entries(mapping ?? {}).filter(([,ids]) =>
    Array.isArray(ids) && ids.length === 1 && String(ids[0]) === segmentId)
  return areas.length === 1 ? areas[0][0] : undefined
}

export function nativeDreameMap(result, entity) {
  const unknown = dreameMap(undefined)
  if (!Array.isArray(result?.segments) || ['unknown','unavailable'].includes(entity?.state)) return unknown
  const {selected_map_index:index,selected_map:name} = entity?.attributes ?? {}
  const groups = new Map()
  for (const segment of result.segments) {
    const parsed = /^(?:(\d+)_)?(\d{1,3})$/.exec(segment?.id)
    if (!parsed || Number(parsed[2]) < 1 || Number(parsed[2]) > 255) continue
    const key = parsed[1] ? 'index:'+parsed[1] : 'name:'+(segment.group ?? '')
    const group = groups.get(key) ?? {segments:[],known:true,key,name:segment.group ?? ''}
    group.segments.push({id:Number(parsed[2]),name:String(segment.name ?? '').slice(0,120)})
    groups.set(key,group)
  }
  if (index != null) {
    const active = groups.get('index:'+index)
    if (active) return active
  }
  if (name) {
    const matching = [...groups.values()].filter(group => group.name === name)
    if (matching.length === 1) return matching[0]
    return unknown
  }
  if (index == null && groups.size === 1) return groups.values().next().value
  return unknown
}

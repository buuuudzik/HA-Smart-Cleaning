import {randomUUID} from 'node:crypto'

export const modes = ['vacuum', 'mop', 'both']
export const defaults = {
  vacuum:'', modeEntity:'', vacuumOption:'', mopOption:'', bothOption:'',
  enabled:false, start:'08:00', end:'21:00', cooldown:3, timeout:90,
  quietEnabled:false, quietStart:'19:00', quietEnd:'08:00', quietSuction:0,
}
export const roomDefaults = {
  name:'', segment:null, sensors:'', door:'', enabled:false, mode:'vacuum', priority:50,
  activity:15, vacant:10, interval:24,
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

export function segmentServiceData(job, settings, now, zone) {
  const payload = {entity_id:job.vacuum,segments:[job.segment]}
  if (settings.quietEnabled && job.mode !== 'mop' && inWindow(now,zone,settings.quietStart,settings.quietEnd)) {
    payload.suction_level = settings.quietSuction
  }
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

export function roomProgress(room, observed, now) {
  const meter = (elapsed,target) => ({elapsed:Math.min(Math.max(0,elapsed),target),target})
  return {
    activity:meter(observed?.ms ?? 0,room.activity*minute),
    vacancy:meter(observed?.vacantAt ? now-observed.vacantAt : 0,room.vacant*minute),
    interval:meter(observed?.lastAttempt ? now-observed.lastAttempt : room.interval*60*minute,room.interval*60*minute),
  }
}

export function rule(data, room, states, now, zone) {
  const observed = data.activity[room.id]
  const progress = roomProgress(room,observed,now)
  if (!data.settings.enabled || !room.enabled) return {reason:'Automation disabled'}
  if (room.segment === null) return {reason:'Set a Dreame segment ID'}
  if (!doorOpen(room,states)) return {reason:'Waiting for the door to open'}
  if (!inWindow(now,zone,data.settings.start,data.settings.end)) return {reason:'Outside cleaning hours'}
  const occupancy = presence(room,states)
  if (occupancy !== 'vacant') return {reason:occupancy === 'occupied' ? 'Motion or presence detected' : 'Presence data unavailable'}
  if (!observed?.vacantAt || progress.vacancy.elapsed < progress.vacancy.target) return {reason:'Waiting for the room to stay empty'}
  if (progress.activity.elapsed < progress.activity.target) return {reason:'Waiting for more room use'}
  if (progress.interval.elapsed < progress.interval.target) return {reason:'Minimum interval between attempts'}
  return {reason:'Ready', score:room.priority*1000 + Math.min(999,Math.floor(observed.ms/minute))}
}

export function observe(data, states, now) {
  for (const room of data.rooms) {
    const occupancy = presence(room,states)
    const stats = data.activity[room.id] ??= {ms:0,vacantAt:0,lastAttempt:0}
    if (stats.occupancy === 'occupied' && stats.since) stats.ms += Math.max(0,now-stats.since)
    stats.since = now
    if (occupancy !== stats.occupancy) stats.vacantAt = occupancy === 'vacant' ? now : 0
    stats.occupancy = occupancy
  }
}

export function makeJob(room, mode, source, vacuum, now) {
  return {id:randomUUID(),roomId:room.id,name:room.name,segment:room.segment,mode,source,vacuum,queuedAt:now}
}

export function log(data, message, detail = '', level = 'info', now = Date.now()) {
  data.logs.unshift({at:now,level,message,detail})
  data.logs.length = Math.min(400,data.logs.length)
}

export function finish(data, outcome, reason, now) {
  const job = data.active
  data.active = null
  const duration = (job.runningMs || 0) + (job.runningAt ? Math.max(0,now-job.runningAt) : 0)
  const record = {...job,outcome,reason,finishedAt:now,duration}
  data.history.unshift(record)
  data.history.length = Math.min(3000,data.history.length)
  if (outcome === 'completed') {
    const activity = data.activity[job.roomId]
    if (activity) activity.ms = 0
  }
  log(data,outcome,job.name + ' · ' + reason,outcome === 'completed' ? 'info' : 'warn',now)
  return record
}

export function progress(data, state, now) {
  const job = data.active
  if (!job?.segmentRequested) return
  if (state === 'cleaning') {
    job.startedAt ||= now
    job.runningAt ||= now
    job.stoppedAt = 0
  } else {
    if (job.runningAt) job.runningMs = (job.runningMs || 0) + Math.max(0,now-job.runningAt)
    job.runningAt = 0
    if (state === 'error') finish(data,job.startedAt ? 'partial' : 'failed','Robot reported an error',now)
    else if (ready.has(state) && job.startedAt) job.stoppedAt ||= now
    else job.stoppedAt = 0
  }
}

export function completion(data, event, now) {
  const job = data.active
  if (!job?.segmentRequested || event.entity_id !== job.vacuum || typeof event.completed !== 'boolean') return
  if (Array.isArray(event.active_segments) && event.active_segments.length &&
      (event.active_segments.length !== 1 || Number(event.active_segments[0]) !== job.segment)) {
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
    else if (event.skipped_segments?.some(segment => Number(segment) === job.segment)) {
      finish(data,'partial','Dreame skipped this segment',now)
    } else finish(data,'completed','Dreame completion event',now)
  }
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

import http from 'node:http'
import {setTimeout as wait} from 'node:timers/promises'
import {createHash,randomUUID} from 'node:crypto'
import {chmodSync,lstatSync,mkdirSync,readFileSync,renameSync,unlinkSync,writeFileSync} from 'node:fs'
import {mkdir,readFile,rename,rm,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {createHomeAssistant} from './ha.mjs'
import {blank, defaults, roomDefaults, modes, minute, ready, inWindow, entitiesFor, doorOpen, presence, automationPresence, observe, resumeObservation, roomPaused, rule, roomProgress, roomCleaningHistory, dreameProfiles, resolveCleaningProfile, quietLimit, nativeSuctionControl, associatedSuctionEntity, segmentServiceData, dreameMap, nativeDreameMap, mappedCleaningArea, segmentProblem, jobRooms, takeQueuedJob, estimateRoute, recordFault, faultStatistics, makeJob, log, finish, progress, completion, statistics, canConfirmCleaning, confirmCleaning, jobEstimate, settleStoppedJob, vacuumInterrupted, canResumeAfterError, operationalFault, canRateCleaning, rateCleaning, cleaningPlanning, applyCleaningSuggestion} from './model.mjs'

const dir = process.env.SMART_CLEANING_DATA || '/data'
const file = join(dir,'smart-cleaning.json')
const version = readFileSync(new URL('config.yaml',import.meta.url),'utf8').match(/^version: "(.*?)"/m)[1]
mkdirSync(dir,{recursive:true})
let data
try {data = JSON.parse(readFileSync(file,'utf8'))}
catch (error) {if (error.code !== 'ENOENT') throw error; data = blank()}
data.settings = {...defaults,...data.settings}
data.scenes ??= []
data.floorPlan ??= {image:'',shapes:[]}
data.faults ??= []
data.completedCounts ??= Object.fromEntries([...new Set(data.history.map(job=>job.vacuum))]
  .map(vacuum=>[vacuum,data.history.filter(job=>job.vacuum===vacuum && job.outcome==='completed').length]))
const states = new Map()
const trackedSensors = new Set()
function updateTrackedSensors() {
  trackedSensors.clear()
  for (const room of data.rooms) for (const id of entitiesFor(room)) trackedSensors.add(id)
}
updateTrackedSensors()
const ha = createHomeAssistant({token:process.env.SUPERVISOR_TOKEN,core:process.env.SMART_CLEANING_CORE})
let timezone, language, connected = false, connectionMessage = ''
let dispatching = false
let persistedAt = 0
let nativeCatalog, catalogRequest, catalogCheckedAt = 0

const home = process.env.SMART_CLEANING_HA_CONFIG || '/homeassistant'
const cardPath = process.env.SMART_CLEANING_CARDS || '/homeassistant/www/smart-cleaning'
const cardFile = new URL('web/dashboard-card.js',import.meta.url)

async function installCards() {
  await mkdir(cardPath,{recursive:true})
  const card = await readFile(cardFile)
  const version = createHash('sha256').update(card).digest('hex').slice(0,16)
  const atomic = async (target,body) => {
    const temporary = target+'.'+randomUUID()+'.tmp'
    try {
      await writeFile(temporary,body,{flag:'wx'})
      await rename(temporary,target)
    } finally {
      await rm(temporary,{force:true})
    }
  }
  await atomic(join(cardPath,'card-'+version+'.js'),card)
  await atomic(join(cardPath,'version.json'),JSON.stringify({version}))
  await atomic(join(cardPath,'dashboard-card.js'),`const response = await fetch(new URL('./version.json',import.meta.url),{cache:'no-store'})
if (!response.ok) throw new Error('Smart Cleaning dashboard assets are unavailable')
const {version} = await response.json()
if (!/^[a-f0-9]{16}$/.test(version)) throw new Error('Invalid Smart Cleaning dashboard version')
await import(new URL('./card-' + version + '.js',import.meta.url).href)
`)
  const integration = join(home,'custom_components','smart_cleaning')
  await mkdir(integration,{recursive:true})
  for (const filename of ['manifest.json','__init__.py']) {
    await atomic(join(integration,filename),
      await readFile(new URL('custom_components/smart_cleaning/'+filename,import.meta.url)))
  }
}
if (process.env.SUPERVISOR_TOKEN) installCards().catch(error=>{
  console.warn('Smart Cleaning dashboard card installation:',error.message)
})

function save() {
  writeFileSync(file+'.tmp',JSON.stringify(data),{mode:0o600})
  renameSync(file+'.tmp',file)
  persistedAt = Date.now()
}

function currentOperationalFault(values=states) {
  return operationalFault(values.get(data.settings.operationalErrorEntity)?.state)
}

function monitorVacuum(state,now) {
  const fault = currentOperationalFault()
  if (fault && data.active) data.active.operationalFaultLabel = fault.label
  progress(data,fault ? 'error' : state,now)
}

function operationalSensorReady() {
  const id = data.settings.operationalErrorEntity
  const state = states.get(id)?.state
  return !id || Boolean(state && !['unknown','unavailable'].includes(state) && !operationalFault(state))
}

function suspendJobTiming(now) {
  if (data.active?.runningAt) {
    data.active.runningMs = (data.active.runningMs || 0) + Math.max(0,now-data.active.runningAt)
    data.active.runningAt = 0
  }
  if (data.active) {
    if (data.active.startedAt) data.active.observationGap = true
    data.active.stoppedAt = 0
  }
}
suspendJobTiming(Math.min(Date.now(),data.active?.observedAt || 0))
ha.connect({
  snapshot(values,zone,lang) {
    states.clear()
    for (const value of values) states.set(value.entity_id,value)
    timezone = zone
    language = lang
    connected = true
    catalogCheckedAt = 0
    void refreshCatalog()
    connectionMessage = ''
    const now = Date.now()
    resumeObservation(data,states,now)
    if (data.active) {
      monitorVacuum(states.get(data.active.vacuum)?.state,now)
      if (data.active) data.active.observedAt = now
    }
    log(data,'Home Assistant connected')
    save()
  },
  connection(ok,reason) {
    if (connected || connectionMessage !== reason) {
      log(data,'Home Assistant offline',reason,'warn')
      suspendJobTiming(Date.now())
      save()
    }
    connected = ok
    connectionMessage = reason
  },
  event(event) {
    const {entity_id:id,new_state:next} = event.data
    const now = Date.now()
    if (event.event_type === 'call_service') {
      const job = data.active
      const firedAt = Date.parse(event.time_fired)
      if (vacuumInterrupted(job,event.data) && (!Number.isFinite(firedAt) || firedAt >= job.sentAt)) {
        job.stopRequested = true
        save()
      }
      return
    }
    if (event.event_type === 'dreame_vacuum_task_status') {
      const firedAt = Date.parse(event.time_fired)
      if (data.active?.vacuum === id && (!Number.isFinite(firedAt) || firedAt >= data.active.sentAt)) {
        completion(data,event.data,now)
        if (data.active === null) {
          data.dockedAt = now
          save()
        }
      }
      return
    }
    if (event.event_type !== 'state_changed') {
      if (id === data.settings.vacuum && recordFault(data,event.data,now)) save()
      return
    }
    const current = states.get(id)
    const nextAt = Date.parse(next?.last_updated ?? event.time_fired)
    const currentAt = Date.parse(current?.last_updated)
    if (nextAt < currentAt) return
    const previous = current?.state
    if (next) states.set(id,next)
    else states.delete(id)
    if (previous === next?.state) return
    if (id === data.settings.operationalErrorEntity) {
      const fault = operationalFault(next?.state)
      if (fault && fault.key !== operationalFault(previous)?.key) {
        recordFault(data,{entity_id:data.settings.vacuum,error:fault.label,operationalKey:fault.key},now)
      }
      if (data.active?.vacuum === data.settings.vacuum) monitorVacuum(states.get(data.active.vacuum)?.state,now)
      save()
    }
    if (trackedSensors.has(id)) observe(data,states,now)
    if (id === data.settings.vacuum && ready.has(next?.state) && !ready.has(previous)) data.dockedAt = now
    if (data.active?.vacuum === id) {
      const wasStarted = data.active.startedAt
      monitorVacuum(next?.state,now)
      if (!wasStarted && data.active?.startedAt) log(data,'Cleaning started',data.active.name)
      if (data.active) data.active.observedAt = now
    }
    if (id === data.settings.vacuum || trackedSensors.has(id)) save()
  },
},'dreame_vacuum_task_status','dreame_vacuum_error','dreame_vacuum_warning','dreame_vacuum_low_water')

function call(domain,service,service_data) {
  return ha.call('call_service',{domain,service,service_data})
}

function modeOption(mode) {
  return data.settings[mode+'Option'] || dreameProfiles(states.get(data.settings.modeEntity)?.attributes?.options)[mode]
}

let suctionRetryAt=0
function setSuction(control,level) {
  return control.domain==='select'
    ? call('select','select_option',{entity_id:control.id,option:level})
    : call('vacuum','set_fan_speed',{entity_id:control.id,fan_speed:level})
}
function suctionValue(control,values) {
  const state=values.get(control.id)
  return control.domain==='select' ? state?.state : state?.attributes?.fan_speed
}
async function restoreSuction(now) {
  const control=data.suctionRestore
  if (now < suctionRetryAt || !ready.has(states.get(control.vacuum)?.state)) return
  dispatching=true
  try {
    const values=new Map((await ha.call('get_states')).map(state=>[state.entity_id,state]))
    const value=suctionValue(control,values)
    if (!value || ['unavailable','unknown'].includes(value)) throw new Error('Suction control is unavailable')
    if (value===control.option) await setSuction(control,control.previous)
    delete data.suctionRestore
    save()
  } catch (error) {
    suctionRetryAt=now+minute
    log(data,'Could not restore robot suction',error.message,'warn')
    save()
  } finally {dispatching=false}
}

async function dispatch(job, now) {
  data.active = {...job,sentAt:now,observedAt:now}
  const active = data.active
  const previousAttempt=data.activity[job.roomId]?.lastAttempt ?? 0
  for (const member of jobRooms(job)) {
    const activity=data.activity[member.roomId] ??= {ms:0,vacantAt:0,lastAttempt:0}
    activity.lastAttempt=now
  }
  const activity=data.activity[job.roomId]
  log(data,'Dispatching',job.name+' · '+job.mode)
  save()
  dispatching = true
  let segmentCommand = false
  try {
    const {settings} = data
    const modeState = states.get(settings.modeEntity)
    const limit=quietLimit(job,settings,now,timezone)
    const profile=resolveCleaningProfile(modeState?.attributes?.options,job.mode,settings[job.mode+'Option'],limit)
    const {option}=profile
    if (settings.modeEntity) {
      if (!option || !Array.isArray(modeState?.attributes.options) || !modeState.attributes.options.includes(option)) {
        throw new Error('Configured cleaning mode is unavailable')
      }
      if (modeState.state !== option) await call('select','select_option',{entity_id:settings.modeEntity,option})
    } else {
      throw new Error('Configure a cleaning mode select in Settings')
    }
    let current
    for (let attempt = 0; attempt < 5; attempt++) {
      if (attempt) await wait(600)
      const live = await ha.call('get_states')
      current = new Map(live.map(entity => [entity.entity_id,entity]))
      if (current.get(settings.modeEntity)?.state === option) break
    }
    if (current.get(settings.modeEntity)?.state !== option) throw new Error('Dreame did not confirm the requested mode')
    if (currentOperationalFault(current) || currentOperationalFault()) throw new Error('Clear the robot error before cleaning')
    if (!ready.has(current.get(job.vacuum)?.state)) throw new Error('Robot is no longer ready')
    const members=jobRooms(job)
    const rooms=members.map(member=>{
      const room=data.rooms.find(room=>room.id===member.roomId)
      if (!room || room.segment!==member.segment || (room.segmentMap ?? '')!==(member.segmentMap ?? '')) {
        throw new Error('Room assignment changed — queue it again')
      }
      return room
    })
    const room=rooms[0]
    let map = dreameMap(current.get(job.vacuum))
    if (!map.known) {
      const result = await refreshCatalog(true)
      map = nativeDreameMap(result,current.get(job.vacuum))
    }
    for (const room of rooms) {
      const problem=segmentProblem(room,map)
      if (problem) throw new Error(problem)
    }
    const services = await ha.call('get_services',{})
    let service = 'vacuum_clean_segment', domain = 'dreame_vacuum', nativeArea
    if (!services.dreame_vacuum?.vacuum_clean_segment) {
      if (!services.vacuum?.clean_area) throw new Error('Home Assistant has no room cleaning action for this robot')
      const entry = await ha.call('config/entity_registry/get',{entity_id:job.vacuum})
      nativeArea = members.map(member=>mappedCleaningArea(entry?.options?.vacuum?.area_mapping,map,member.segment))
      if (nativeArea.some(area=>!area)) throw new Error('Map this segment to its own Home Assistant area before cleaning')
      service = 'clean_area'
      domain = 'vacuum'
    }
    if (job.source === 'auto' && roomPaused(room,Date.now())) {
      activity.lastAttempt = previousAttempt
      throw new Error('Room automation paused')
    }
    if (job.source === 'auto' && (!room || automationPresence(room,current,data.activity[room.id],Date.now()) !== 'vacant' || !doorOpen(room,current))) {
      throw new Error('The room is no longer vacant')
    }
    if (!connected || data.active !== active) return
    if (job.source === 'auto') {
      if (!data.settings.enabled || !room?.enabled) throw new Error('Automation disabled')
      if (!inWindow(Date.now(),timezone,data.settings.start,data.settings.end)) throw new Error('Outside cleaning hours')
    }
    const payload = segmentServiceData(job,data.settings,now,timezone)
    payload.segments=members.map(member=>member.segment)
    if (profile.usesQuietProfile) delete payload.suction_level
    active.profile=option
    if (nativeArea && (payload.water_volume != null || payload.repeats != null)) {
      throw new Error('Home Assistant area cleaning cannot apply custom water level or passes')
    }
    let suctionApplied=payload.suction_level != null
    if (nativeArea && suctionApplied) {
      let control=nativeSuctionControl(current,job.vacuum,data.settings.suctionEntity,payload.suction_level)
      if (!control && !data.settings.suctionEntity) {
        const registry=await ha.call('config/entity_registry/list',{}).catch(()=>[])
        const discovered=associatedSuctionEntity(registry,job.vacuum)
        if (discovered) control=nativeSuctionControl(current,job.vacuum,discovered,payload.suction_level)
      }
      if (!control) {
        if (!data.settings.allowRobotSuction) throw new Error('Suction control unavailable. Turn off quiet cleaning or allow robot suction in Settings.')
        suctionApplied=false
        log(data,'Using robot suction because the requested level is unavailable',job.name,'warn')
      } else if (control.previous!==control.option) {
        data.suctionRestore=control
        save()
        await setSuction(control,control.option)
        let confirmed=false
        for (let attempt=0;attempt<5;attempt++) {
          if (attempt) await wait(600)
          current=new Map((await ha.call('get_states')).map(state=>[state.entity_id,state]))
          if (suctionValue(control,current)===control.option) {confirmed=true;break}
        }
        if (!confirmed) throw new Error('Dreame did not confirm the requested suction level')
      }
    }
    if (!connected || data.active!==active) return
    if (currentOperationalFault(current) || currentOperationalFault()) throw new Error('Clear the robot error before cleaning')
    if (!ready.has(current.get(job.vacuum)?.state)) throw new Error('Robot is no longer ready')
    if (job.source==='auto' && (roomPaused(room,Date.now()) || !room.enabled || !data.settings.enabled ||
        !inWindow(Date.now(),timezone,data.settings.start,data.settings.end) ||
        automationPresence(room,current,data.activity[room.id],Date.now())!=='vacant' || !doorOpen(room,current))) {
      activity.lastAttempt=previousAttempt
      throw new Error('Room is no longer eligible for automatic cleaning')
    }
    if (profile.usesQuietProfile || (suctionApplied && limit != null)) {
      active.quietSuction = profile.usesQuietProfile ? 0 : payload.suction_level
      log(data,'Quiet suction requested',job.name)
    }
    active.segmentRequested = true
    save()
    segmentCommand = true
    await call(domain,service,nativeArea ? {entity_id:job.vacuum,cleaning_area_id:nativeArea} : payload)
    if (data.active === active) active.accepted = true
    save()
  } catch (error) {
    if (data.active === active) {
      if (segmentCommand && (!error.haRejected || active.startedAt)) {
        active.dispatchError = error.message
        log(data,'Dispatch response failed',error.message,'warn')
        save()
      } else {
        finish(data,'failed',error.message,Date.now())
        save()
      }
    }
  } finally {dispatching = false}
}

async function resumeAfterError(job,now) {
  job.resumeAttemptedAt = now
  log(data,'Resume after robot error requested',job.name,'info',now)
  save()
  dispatching = true
  try {
    await call('vacuum','start',{entity_id:job.vacuum})
  } catch (error) {
    log(data,'Resume after robot error failed',error.message,'warn')
    save()
  } finally {dispatching = false}
}

function evaluate() {
  const now = Date.now()
  if (!connected || dispatching) return
  void refreshCatalog()
  observe(data,states,now)
  const {settings,active} = data
  if (active) {
    active.observedAt = now
    if (!active.startedAt && !active.errorAt && now-active.sentAt >= 3*minute) {
      finish(data,active.segmentRequested ? 'unverified' : 'failed',active.dispatchError || 'No confirmed cleaning start',now)
      save()
    } else if (settleStoppedJob(data,now)) {
      save()
    } else if (now-active.sentAt >= settings.timeout*minute) {
      if (active.reportedFault) finish(data,active.startedAt?'partial':'failed',active.operationalFaultLabel ?? 'Robot reported an error',now)
      else finish(data,active.startedAt ? 'partial' : 'unverified','Monitoring timeout',now)
      save()
    } else if (operationalSensorReady() && canResumeAfterError(active,states.get(active.vacuum)?.state,settings,now)) {
      void resumeAfterError(active,now)
    }
    if (now-persistedAt >= minute) save()
    return
  }
  if (data.suctionRestore) {
    void restoreSuction(now)
    return
  }
  if (now-persistedAt >= minute) save()
  if (currentOperationalFault() || !ready.has(states.get(settings.vacuum)?.state) || now-data.dockedAt < settings.cooldown*minute) return
  const manual = takeQueuedJob(data.queue)
  if (manual) {
    void dispatch(manual,now)
    return
  }
  const map = currentMap()
  const candidates = data.rooms.map(room => ({room,...roomRule(room,map,now)}))
    .filter(candidate => candidate.score !== undefined)
    .sort((a,b) => b.score-a.score)
  if (candidates.length) {
    const {room,score} = candidates[0]
    log(data,'Automatic rule matched',room.name+' · '+score)
    const observed = data.activity[room.id]
    const job = makeJob(room,room.mode,'auto',settings.vacuum,now)
    job.planning = {
      activity:observed.ms / minute,
      interval:observed.lastAttempt ? (now - observed.lastAttempt) / (60 * minute) : null,
    }
    void dispatch(job,now)
  }
}
setInterval(evaluate,5000)

const entityPattern = /^[a-z0-9_]+\.[a-z0-9_]+$/
function entity(value,prefix) {
  if (typeof value !== 'string' || (value && (!entityPattern.test(value) || !value.startsWith(prefix+'.')))) {
    throw new Error('Invalid '+prefix+' entity')
  }
  return value
}
function bounded(value,min,max) {
  if (value === '' || !Number.isInteger(Number(value)) || Number(value) < min || Number(value) > max) throw new Error('Number outside allowed range')
  return Number(value)
}
function text(value,limit=120) {
  if (typeof value !== 'string' || value.length > limit) throw new Error('Invalid text')
  return value.trim()
}
function clock(value) {
  if (typeof value !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) throw new Error('Invalid time')
  return value
}
function readSettings(value) {
  return {
    vacuum:entity(value.vacuum,'vacuum'),operationalErrorEntity:entity(value.operationalErrorEntity ?? '','sensor'),modeEntity:entity(value.modeEntity,'select'),
    vacuumOption:text(value.vacuumOption),mopOption:text(value.mopOption),bothOption:text(value.bothOption),
    vacuumThenMopOption:text(value.vacuumThenMopOption ?? ''),
    enabled:value.enabled === true,start:clock(value.start),end:clock(value.end),
    cooldown:bounded(value.cooldown,0,60),timeout:bounded(value.timeout,5,240),
    resumeAfterError:value.resumeAfterError === true,widgetsAdminOnly:value.widgetsAdminOnly === true,forceQuiet:value.forceQuiet === true,allowRobotSuction:value.allowRobotSuction === true,suctionEntity:entity(value.suctionEntity ?? '','select'),
    quietEnabled:value.quietEnabled === true,quietStart:clock(value.quietStart ?? defaults.quietStart),
    quietEnd:clock(value.quietEnd ?? defaults.quietEnd),quietSuction:bounded(value.quietSuction ?? defaults.quietSuction,0,1),
  }
}
function readRoom(value,id) {
  const optionalNumber = (value,min,max) => value == null || value === '' ? null : bounded(value,min,max)
  const room = {
    id, name:text(value.name), icon:text(value.icon ?? 'room',24), segmentMap:text(value.segmentMap ?? '',180), robotName:text(value.robotName ?? ''),
    segment:value.segment === null || value.segment === '' ? null : bounded(value.segment,1,255),
    sensors:text(value.sensors,2000).split(/[\s,]+/).filter(Boolean)
      .map(id => entity(id,id.startsWith('switch.') ? 'switch' : 'binary_sensor')).join(', '),
    door:entity(value.door ?? '','binary_sensor'),
    enabled:value.enabled === true, pausedUntil:value.pausedUntil == null ? null : bounded(value.pausedUntil,-1,Number.MAX_SAFE_INTEGER), mode:value.mode, priority:bounded(value.priority,0,100),
    passes:optionalNumber(value.passes,1,3),suction:optionalNumber(value.suction,0,3),water:optionalNumber(value.water,1,3),
    ignoreShortPresence:value.ignoreShortPresence === true,
    shortPresenceSeconds:bounded(value.shortPresenceSeconds ?? roomDefaults.shortPresenceSeconds,1,3600),
    activity:bounded(value.activity,0,1440),vacant:bounded(value.vacant,0,1440),interval:bounded(value.interval,1,720),
  }
  if (!room.name || !modes.includes(room.mode) || (room.enabled && !room.sensors)) throw new Error('Enter a room name, mode and presence sensors for automation')
  return room
}

function readFloorPlan(value) {
  if (!value || typeof value.image !== 'string' || value.image.length>650000 ||
      (value.image && !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value.image)) ||
      !Array.isArray(value.shapes) || value.shapes.length>255) throw new Error('Invalid floor plan')
  let pointsTotal=0
  const seen=new Set()
  const shapes=value.shapes.map(({roomId,points})=>{
    if (typeof roomId!=='string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(roomId) || seen.has(roomId) ||
        !Array.isArray(points) || points.length<3 || points.length>100) throw new Error('Invalid floor plan')
    seen.add(roomId)
    pointsTotal+=points.length
    if (pointsTotal>3000 || points.some(point=>!Array.isArray(point) || point.length!==2 ||
        point.some(value=>!Number.isFinite(value) || value<0 || value>1))) throw new Error('Invalid floor plan')
    return {roomId,points}
  })
  return {image:value.image,shapes}
}

function readScene(value,id) {
  const name=text(value.name,100)
  if (!name || !modes.includes(value.mode) || !Array.isArray(value.ids) || !value.ids.length || value.ids.length>255 ||
      value.ids.some(room=>typeof room!=='string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(room))) throw new Error('Choose a scene name, mode and at least one room')
  return {id,name,mode:value.mode,ids:[...new Set(value.ids)],groupRooms:value.groupRooms===true}
}

function configurationBackup() {
  return {format:'smart-cleaning-config',version:1,settings:data.settings,rooms:data.rooms,floorPlan:data.floorPlan,scenes:data.scenes}
}

function restoreConfiguration(value) {
  if (data.active || data.queue.length) throw new Error('Wait for the queue before restoring configuration')
  if (value?.format !== 'smart-cleaning-config' || value.version !== 1 || !Array.isArray(value.rooms) || value.rooms.length > 255) {
    throw new Error('Unsupported Smart Cleaning backup')
  }
  const settings = {...readSettings(value.settings),enabled:false}
  const ids = new Set(), segments = new Set()
  const rooms = value.rooms.map(room => {
    const id = room.id ?? randomUUID()
    if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(id) || id in Object.prototype || ids.has(id)) throw new Error('Invalid or duplicate room ID')
    ids.add(id)
    const configured = readRoom(room,id)
    if (configured.segment !== null) {
      if (segments.has(configured.segment)) throw new Error('This segment already belongs to a room')
      segments.add(configured.segment)
    }
    return configured
  })
  const floorPlan=value.floorPlan ? readFloorPlan(value.floorPlan) : {image:'',shapes:[]}
  const sceneIds=new Set()
  const sceneBackup=value.scenes ?? []
  if (!Array.isArray(sceneBackup) || sceneBackup.length>100) throw new Error('Invalid scene backup')
  const scenes=sceneBackup.map(scene=>{
    const id=scene.id
    if (typeof id!=='string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(id) || sceneIds.has(id)) throw new Error('Invalid scene backup')
    sceneIds.add(id)
    return readScene(scene,id)
  })
  data.settings = settings
  data.rooms = rooms
  data.floorPlan = floorPlan
  data.scenes = scenes
  data.activity = {}
  data.dockedAt = 0
  void refreshCatalog()
  updateTrackedSensors()
  log(data,'Configuration restored',String(rooms.length))
}

async function body(req) {
  let raw = ''
  for await (const chunk of req) {
    raw += chunk
    if (raw.length > 1_000_000) throw new Error('Request too large')
  }
  return JSON.parse(raw)
}

async function refreshCatalog(force = false) {
  const entity_id = data.settings.vacuum
  if (!connected || !entity_id || dreameMap(states.get(entity_id)).known) return undefined
  if (catalogRequest?.entity === entity_id) return catalogRequest.promise
  if (!force && Date.now()-catalogCheckedAt < 15_000 && nativeCatalog?.entity === entity_id) return nativeCatalog.result
  catalogCheckedAt = Date.now()
  const request = {entity:entity_id}
  catalogRequest = request
  request.promise = (async()=>{
    let result
    try {result = await ha.call('vacuum/get_segments',{entity_id})}
    catch { /* Older Home Assistant versions can lack this command. */ }
    if (catalogRequest === request) {
      nativeCatalog={entity:entity_id,result}
      catalogRequest=undefined
    }
    return result
  })()
  return request.promise
}

function currentMap() {
  const vacuum=data.settings.vacuum
  const entity=connected ? states.get(vacuum) : undefined
  const map=dreameMap(entity)
  return !map.known && entity && nativeCatalog?.entity === vacuum
    ? nativeDreameMap(nativeCatalog.result,entity) : map
}
function roomRule(room, map, now) {
  if (roomPaused(room,now)) return {reason:'Room automation paused'}
  const reason = segmentProblem(room,map)
  if (reason) return {reason}
  if (!connected) return {reason:'Offline'}
  const result=rule(data,room,states,now,timezone)
  return result.score !== undefined && !modeOption(room.mode) ? {reason:'Configure the selected cleaning mode in Settings'} : result
}

function canRetryWithRobotSuction(job) {
  return job.outcome==='failed' && (job.reason==='Configure a supported suction control for Home Assistant area cleaning' ||
    job.reason==='Suction control unavailable. Turn off quiet cleaning or allow robot suction in Settings.')
}

const robotControls = {
  pause:['cleaning'],
  start:['paused'],
  stop:['cleaning','paused','returning'],
  return_to_base:['cleaning','paused','idle','error'],
}

function availableRobotControls() {
  if (!connected || dispatching) return []
  const state = states.get(data.settings.vacuum)?.state
  return Object.entries(robotControls).filter(([service,allowed])=>allowed.includes(state) && (service !== 'start' || operationalSensorReady())).map(([service])=>service)
}

function summary(includePlan,includePlanning = false) {
  const now = Date.now()
  const map = currentMap()
  const stats = statistics(data.history)
  const cleaningHistory = roomCleaningHistory(data.history,now,timezone)
  const average = jobEstimate(data.active,stats)
  return {version,language,timezone,connected,connectionMessage,settings:data.settings,roomDefaults,scenes:data.scenes,map,segments:map.segments,availableModes:modes.filter(mode=>modeOption(mode)),
    floorPlan:includePlan ? data.floorPlan : undefined,
    planning:includePlanning ? cleaningPlanning(data.rooms,data.history,data.settings.vacuum,now) : undefined,
    route:estimateRoute(data,stats,map,now,timezone,connected,ready.has(states.get(data.settings.vacuum)?.state),data.dockedAt+data.settings.cooldown*minute,states),
    faults:faultStatistics(data.faults,data.settings.vacuum),faultHistory:data.faults.filter(item=>item.vacuum===data.settings.vacuum),
    robot:states.get(data.settings.vacuum)?.state,robotControls:availableRobotControls(),operationalFault:connected ? currentOperationalFault()?.label : null,queue:data.queue,active:data.active && {...data.active,average},
    rooms:data.rooms.map(room => ({...room,
      occupancy:presence(room,states),paused:roomPaused(room,now),
      progress:roomProgress(room,data.activity[room.id],now),
      segmentProblem:segmentProblem(room,map),rule:roomRule(room,map,now),
      ...cleaningHistory.get(room.id),
      averages:stats.filter(row => row.roomId === room.id && row.samples > 0),
    })),
    history:data.history.map(job=>({...job,retryRobotSuction:canRetryWithRobotSuction(job),canConfirm:canConfirmCleaning(job),canRate:canRateCleaning(job,now)})),logs:data.logs,stats,
    entities:[...states.values()].filter(item => /^(vacuum|binary_sensor|sensor|select|switch)\./.test(item.entity_id))
      .map(item => ({id:item.entity_id,name:item.attributes.friendly_name,state:item.state,options:item.attributes.options})),
  }
}

function dashboard() {
  const view=summary(false)
  const {enabled,start,end}=view.settings
  return {
    connected:view.connected,robot:view.robot,timeZone:view.timezone,enabled,start,end,
    modes:view.availableModes,
    rooms:view.rooms.map(({id,name,icon,enabled,mode,occupancy,segmentProblem,rule,lastVacuum,lastMop,progress})=>
      ({id,name,icon,enabled,mode,occupancy,segmentProblem,rule:rule.reason,lastVacuum,lastMop,progress})),
    active:view.active && {id:view.active.id,roomId:view.active.roomId,roomIds:jobRooms(view.active).map(room=>room.roomId),name:view.active.name,mode:view.active.mode,stopRequested:view.active.stopRequested},
    queue:view.queue.map(({id,roomId,name,mode})=>({id,roomId,name,mode})),
    finish:view.route.finish,
  }
}

async function mutate(action,value) {
  switch (action) {
    case 'install-cards': await installCards(); return
    case 'room-pause': {
      const room=data.rooms.find(room=>room.id===value.id)
      if (!room) throw new Error('Room not found')
      room.pausedUntil=value.minutes === null ? -1 : value.minutes === 0 ? null : Date.now()+bounded(value.minutes,1,10080)*minute
      log(data,room.pausedUntil ? 'Room automation paused' : 'Room automation resumed',room.name)
      break
    }
    case 'room-toggle': {
      const room=data.rooms.find(room=>room.id===value.id)
      if (!room) throw new Error('Room not found')
      if (value.enabled===true && !room.sensors) throw new Error('Add presence sensors before enabling room automation')
      room.enabled=value.enabled===true
      log(data,'Room saved',room.name)
      break
    }
    case 'floor-plan': {
      const plan=readFloorPlan(value)
      if (plan.shapes.some(shape=>!data.rooms.some(room=>room.id===shape.roomId))) throw new Error('Room not found')
      data.floorPlan=plan
      break
    }
    case 'restore': restoreConfiguration(value); break;
    case 'schedule': {
      const start = clock(value.start ?? data.settings.start), end = clock(value.end ?? data.settings.end)
      const enabled = value.enabled === undefined ? data.settings.enabled : value.enabled === true
      if (enabled && (!data.settings.vacuum || !data.settings.modeEntity || !modes.some(mode => modeOption(mode)))) throw new Error('Configure the robot and cleaning mode first')
      const forceQuiet = value.forceQuiet === undefined ? data.settings.forceQuiet : value.forceQuiet === true
      Object.assign(data.settings,{start,end,enabled,forceQuiet})
      log(data,'Settings saved')
      break
    }
    case 'settings': {
      if (data.active || data.queue.length) throw new Error('Wait for the queue before changing robot settings')
      const next = readSettings({...value,forceQuiet:data.settings.forceQuiet})
      if (next.enabled && (!next.vacuum || !next.modeEntity || !modes.some(mode => next[mode+'Option'] || dreameProfiles(states.get(next.modeEntity)?.attributes?.options)[mode]))) throw new Error('Configure the robot and cleaning mode first')
      if (next.vacuum !== data.settings.vacuum) data.dockedAt = 0
      data.settings = next
      void refreshCatalog()
      log(data,'Settings saved')
      break
    }
    case 'room': {
      const existing = data.rooms.find(room => room.id === value.id)
      const room = readRoom({...value,icon:value.icon ?? existing?.icon,pausedUntil:existing?.pausedUntil ?? null},existing?.id || randomUUID())
      const map = currentMap()
      if (value.selectMap === true) {
        if (!map.known || (value.segmentMap ?? '') !== map.key || !map.segments.some(segment => segment.id === room.segment)) {
          throw new Error('Dreame map changed — choose the room again')
        }
        room.segmentMap = map.key
      } else if (existing?.segment === room.segment) room.segmentMap = existing.segmentMap ?? ''
      else room.segmentMap = ''

      if (room.segment !== null && data.rooms.some(other => other.segment === room.segment && other.id !== room.id)) throw new Error('This segment already belongs to a room')
      if (existing) {
        if (existing.sensors !== room.sensors) delete data.activity[room.id]
        else if (existing.ignoreShortPresence !== room.ignoreShortPresence || existing.shortPresenceSeconds !== room.shortPresenceSeconds) {
          const prior = data.activity[room.id]
          if (prior) data.activity[room.id] = {ms:prior.ms,lastAttempt:prior.lastAttempt,vacantAt:0}
        }
        Object.assign(existing,room)
      } else data.rooms.push(room)
      updateTrackedSensors()
      log(data,'Room saved',room.name)
      break
    }
    case 'remove': {
      if ([...data.queue,...jobRooms(data.active)].some(job => job.roomId === value.id)) throw new Error('Room has pending work')
      data.rooms = data.rooms.filter(room => room.id !== value.id)
      delete data.activity[value.id]
      data.floorPlan.shapes=data.floorPlan.shapes.filter(shape=>shape.roomId!==value.id)
      updateTrackedSensors()
      log(data,'Room removed')
      break
    }
    case 'scene-save': {
      const index=data.scenes.findIndex(scene=>scene.id===value.id)
      if (value.id && index<0) throw new Error('Scene not found')
      if (index<0 && data.scenes.length>=100) throw new Error('Scene limit reached')
      const scene=readScene(value,data.scenes[index]?.id ?? randomUUID())
      if (scene.ids.some(id=>!data.rooms.some(room=>room.id===id))) throw new Error('Room not found')
      if (!modeOption(scene.mode)) throw new Error('Configure the selected cleaning mode in Settings')
      if (index<0) data.scenes.push(scene)
      else data.scenes[index]=scene
      break
    }
    case 'scene-remove': {
      data.scenes=data.scenes.filter(scene=>scene.id!==value.id)
      break
    }
    case 'scene-run': {
      const scene=data.scenes.find(scene=>scene.id===value.id)
      if (!scene) throw new Error('Scene not found')
      return mutate('queue',{ids:scene.ids,mode:scene.mode,preserveOrder:true,groupRooms:scene.groupRooms})
    }
    case 'rate-cleaning':
      rateCleaning(data,value.id,value.rating)
      break
    case 'apply-cleaning-suggestion':
      applyCleaningSuggestion(data,value,Date.now())
      break
    case 'confirm-cleaning':
      confirmCleaning(data,value.id,value.mode,Date.now())
      break
    case 'queue-retry-default': {
      const job=data.history.find(job=>job.id===value.id)
      if (!job || !canRetryWithRobotSuction(job)) throw new Error('This task cannot be retried with robot suction')
      return mutate('queue',{ids:[job.roomId],mode:job.mode,useRobotSuction:true})
    }
    case 'queue': {
      if (!data.settings.vacuum || !data.settings.modeEntity) throw new Error('Configure the robot and cleaning mode first')
      if (!modes.includes(value.mode) || !modeOption(value.mode)) throw new Error('Configure the selected cleaning mode in Settings')
      if (!Array.isArray(value.ids) || !value.ids.length) throw new Error('Select rooms to clean')
      const rooms = [...new Set(value.ids)].map(id => data.rooms.find(room => room.id === id))
      if (rooms.some(room => room?.segment === null)) throw new Error('Set a Dreame segment ID for each selected room')
      if (rooms.some(room => !room)) throw new Error('Room not found')
      const map = currentMap()
      for (const room of rooms) {
        const problem = segmentProblem(room,map)
        if (problem) throw new Error(problem)
      }
      if (value.preserveOrder !== true) rooms.sort((a,b) => b.priority-a.priority)
      const jobs = rooms.filter(room => ![...data.queue,...jobRooms(data.active)].some(job => job.roomId === room.id && job?.mode === value.mode))
        .map(room => ({...makeJob(room,value.mode,'manual',data.settings.vacuum,Date.now()),...(value.useRobotSuction===true ? {useRobotSuction:true} : {})}))
      if (value.groupRooms===true && jobs.length>1) {
        const batchId=randomUUID()
        for (const job of jobs) job.batchId=batchId
      }
      data.queue.push(...jobs)
      if (jobs.length) log(data,'Rooms queued',jobs.map(job => job.name).join(', '))
      break
    }
    case 'queue-edit': {
      const index=data.queue.findIndex(job=>job.id===value.id)
      if (index<0) throw new Error('Task is no longer waiting in the queue')
      const job=data.queue[index]
      if (value.mode !== undefined) {
        if (!modes.includes(value.mode) || !modeOption(value.mode)) throw new Error('Configure the selected cleaning mode in Settings')
        if ([...jobRooms(data.active),...data.queue].some(other=>other && other!==job && other.roomId===job.roomId && other.mode===value.mode)) {
          throw new Error('A job with this mode already exists for the room')
        }
        job.mode=value.mode
      } else {
        const direction=value.direction
        if (direction!==-1 && direction!==1) throw new Error('Invalid queue direction')
        const next=index+direction
        if (next<0 || next>=data.queue.length) break
        data.queue.splice(index,1)
        data.queue.splice(next,0,job)
      }
      log(data,'Queued task updated',job.name)
      break
    }
    case 'cancel': {
      const queued = data.queue.find(job => job.id === value.id)
      if (queued) {
        data.queue = data.queue.filter(job => job !== queued)
        log(data,'Removed from queue',queued.name)
      }
      break
    }
    case 'robot-control': {
      const service = value?.service
      if (!availableRobotControls().includes(service)) throw new Error('Robot action unavailable in its current state')
      const vacuum = data.settings.vacuum
      const job = data.active?.vacuum === vacuum ? data.active : null
      dispatching = true
      try {
        await call('vacuum',service,{entity_id:vacuum})
        if (job && data.active === job && ['stop','return_to_base'].includes(service)) job.stopRequested = true
        log(data,'Robot command sent',service)
      } catch (error) {
        log(data,'Robot command failed',service+' · '+error.message,'warn')
        save()
        throw error
      } finally {dispatching = false}
      break
    }
    case 'stop': {
      const active = data.active
      if (!active || active.id !== value.id || dispatching) throw new Error('Task is no longer stoppable')
      active.stopRequested = true
      dispatching = true
      save()
      try {await call('vacuum','return_to_base',{entity_id:active.vacuum})}
      catch (error) {
        log(data,'Return command response failed',error.message,'warn')
        save()
        throw error
      } finally {dispatching = false}
      log(data,'Return requested',active.name)
      break
    }
    default: throw new Error('Unknown action')
  }
  save()
}

const assets = new Map([['','index.html'],['index.html','index.html'],['app.js','app.js'],['locale.js','locale.js'],['plan.js','plan.js'],['dashboard-card.js','dashboard-card.js'],['style.css','style.css']])
const mime = {'index.html':'text/html','app.js':'text/javascript','locale.js':'text/javascript','plan.js':'text/javascript','dashboard-card.js':'text/javascript','style.css':'text/css'}
function json(res,value,status=200) {
  res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'})
  res.end(JSON.stringify(value))
}

http.createServer(async (req,res) => {
  const path = req.url.split('?')[0].replace(/^\//,'')
  try {
    if (req.method === 'GET' && path === 'api/backup') {
      res.setHeader('Content-Disposition','attachment; filename="smart-cleaning-config.json"')
      return json(res,configurationBackup())
    }
    if (req.method === 'GET' && path === 'api/dashboard') return json(res,dashboard())
    if (req.method === 'GET' && path === 'api/status') {
      const flags = new URLSearchParams(req.url.split('?')[1])
      return json(res,summary(flags.has('plan'),flags.has('planning')))
    }
    if (req.method === 'POST' && path === 'api/action' && /^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) {
      const {action,value} = await body(req)
      await mutate(action,value)
      return json(res,{ok:true})
    }
    if (req.method === 'GET' && assets.has(path)) {
      const file = assets.get(path)
      const bytes = await readFile(new URL('web/'+file,import.meta.url))
      res.writeHead(200,{'Content-Type':mime[file]+'; charset=utf-8','Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'})
      return res.end(bytes)
    }
    json(res,{error:'Not found'},404)
  } catch (error) {
    json(res,{error:error.message},400)
  }
}).listen(Number(process.env.PORT || 8099),process.env.SMART_CLEANING_BIND || '0.0.0.0')


if (process.env.SUPERVISOR_TOKEN) {
  const socketDir = join(home,'.smart_cleaning')
  const socket = join(socketDir,'cards.sock')
  try {
    mkdirSync(socketDir,{recursive:true,mode:0o700})
    try {
      if (!lstatSync(socket).isSocket()) throw new Error('Dashboard socket path is occupied')
      unlinkSync(socket)
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
    }
    const bridge = http.createServer((req,res)=>{
      if (req.method !== 'GET' || req.url !== '/status') return json(res,{error:'Not found'},404)
      const vacuum = data.settings.vacuum
      const history = roomCleaningHistory(data.history.filter(job=>job.vacuum===vacuum),Date.now(),timezone)
      const rooms = data.rooms.map(({id,name,icon})=>{
        const {lastVacuum,lastMop} = history.get(id) ?? {}
        return {id,name,icon,lastVacuum,lastMop}
      })
      const active = data.active?.vacuum === vacuum && data.active?.startedAt
        ? {roomIds:jobRooms(data.active).map(room=>room.roomId),mode:data.active.mode} : null
      json(res,{vacuum,widgetsAdminOnly:data.settings.widgetsAdminOnly,connected,timeZone:timezone ?? null,
        robot:states.get(vacuum)?.state ?? null,rooms,active})
    })
    bridge.on('error',error=>console.warn('Smart Cleaning dashboard bridge:',error.message))
    bridge.listen(socket,()=>chmodSync(socket,0o600))
  } catch (error) {
    console.warn('Smart Cleaning dashboard bridge:',error.message)
  }
}

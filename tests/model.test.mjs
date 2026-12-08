import test from 'node:test'
import assert from 'node:assert/strict'
import {blank,roomDefaults,inWindow,minute,observe,rule,makeJob,progress,completion,statistics} from '../smart_cleaning/model.mjs'

test('time windows use Home Assistant time zone and support midnight', () => {
  const now = Date.parse('2026-01-01T22:30:00Z')
  assert.equal(inWindow(now,'Europe/Warsaw','22:00','03:00'),true)
  assert.equal(inWindow(now,'Europe/Warsaw','08:00','22:00'),false)
  assert.equal(inWindow(now,'Europe/Warsaw','08:00','08:00'),true)
})

test('presence counts occupied time, requires every sensor to be off, and enforces the attempt interval', () => {
  const data = blank()
  Object.assign(data.settings,{enabled:true,start:'00:00',end:'00:00'})
  const room = {...roomDefaults,id:'kitchen',segment:2,enabled:true,sensors:'binary_sensor.motion,binary_sensor.presence',activity:5,vacant:2}
  data.rooms.push(room)
  const states = new Map([['binary_sensor.motion',{state:'on'}]])
  observe(data,states,minute)
  states.get('binary_sensor.motion').state = 'off'
  observe(data,states,6*minute)
  assert.equal(rule(data,room,states,7*minute,'UTC').reason,'Presence data unavailable')
  states.set('binary_sensor.presence',{state:'off'})
  observe(data,states,7*minute)
  assert.equal(rule(data,room,states,8*minute,'UTC').reason,'Waiting for the room to stay empty')
  assert.equal(rule(data,room,states,9*minute,'UTC').score,50005)
  data.activity.kitchen.lastAttempt = 9*minute
  assert.equal(rule(data,room,states,10*minute,'UTC').reason,'Minimum interval between attempts')
})

test('confirmed and skipped tasks are counted independently and only confirmed durations enter averages', () => {
  const data = blank()
  const room = {id:'kitchen',name:'Kitchen',segment:3}
  for (const skipped of [false,true]) {
    const job = makeJob(room,'both','manual','vacuum.robot',minute)
    data.active = {...job,segmentRequested:true,accepted:true}
    progress(data,'cleaning',2*minute)
    progress(data,'paused',4*minute)
    progress(data,'cleaning',7*minute)
    completion(data,{entity_id:'vacuum.other',completed:true},8*minute)
    assert.ok(data.active)
    completion(data,{entity_id:'vacuum.robot',active_segments:[3],skipped_segments:skipped?[3]:[],completed:true},8*minute)
  }
  const [row] = statistics(data.history)
  assert.equal(row.completed,1)
  assert.equal(row.partial,1)
  assert.equal(row.average,3*minute)
})

test('manual return and mismatched segments do not count as fully cleaned', () => {
  const data = blank()
  const room = {id:'kitchen',name:'Kitchen',segment:3}
  const job = makeJob(room,'vacuum','manual','vacuum.robot',minute)
  data.active = {...job,segmentRequested:true,stopRequested:true,accepted:true}
  completion(data,{entity_id:job.vacuum,completed:true},2*minute)
  assert.equal(data.history[0].outcome,'partial')
  data.active = {...job,segmentRequested:true,accepted:true}
  completion(data,{entity_id:job.vacuum,active_segments:[4],completed:true},2*minute)
  assert.equal(data.history[0].outcome,'unverified')
})

test('Home Assistant language matches variants and defaults to English for unsupported keys', async () => {
  const {supported,translate,frontendLanguage} = await import('../smart_cleaning/web/locale.js')
  const host = {document:{querySelector:()=>({hass:{language:'pl-PL'}})}}
  const frame = {document:{querySelector:()=>null},parent:host}
  assert.equal(supported(frontendLanguage(frame)),'pl')
  assert.equal(supported('de_DE'),'de')
  assert.equal(supported('fr-FR'),'fr')
  assert.equal(supported('ja-JP'),undefined)
  assert.equal(translate('Planning','fr'),'Planification')
  assert.equal(translate('Overview','fr'),'Overview')
  assert.equal(translate('Overview','en'),'Overview')
})

test('imported rooms require a segment and, when configured, an open door for automation', () => {
  const data = blank()
  Object.assign(data.settings,{enabled:true,start:'00:00',end:'00:00'})
  const room = {...roomDefaults,id:'bathroom',enabled:true,sensors:'switch.light',door:'binary_sensor.door',vacant:0,activity:0}
  data.rooms.push(room)
  const states = new Map([['switch.light',{state:'off'}]])
  observe(data,states,minute)
  assert.equal(rule(data,room,states,minute,'UTC').reason,'Set a Dreame segment ID')
  room.segment = 3
  assert.equal(rule(data,room,states,minute,'UTC').reason,'Waiting for the door to open')
  states.set(room.door,{state:'on'})
  assert.equal(rule(data,room,states,minute,'UTC').reason,'Ready')
})

test('room progress exposes the exact counters used by the automatic rule', async () => {
  const {roomProgress} = await import('../smart_cleaning/model.mjs')
  const room = {...roomDefaults,activity:15,vacant:10,interval:1}
  const progress = roomProgress(room,{ms:3*minute,vacantAt:25*minute,lastAttempt:20*minute},30*minute)
  assert.deepEqual(progress,{
    activity:{elapsed:3*minute,target:15*minute},
    vacancy:{elapsed:5*minute,target:10*minute},
    interval:{elapsed:10*minute,target:60*minute},
  })
})

test('quiet hours set suction only on new tasks that include vacuuming and can cross midnight', async () => {
  const {segmentServiceData} = await import('../smart_cleaning/model.mjs')
  const job = {vacuum:'vacuum.robot',segment:4,mode:'vacuum'}
  const settings = {quietEnabled:true,quietStart:'21:00',quietEnd:'07:00',quietSuction:0}
  const night = Date.parse('2026-01-01T22:00:00Z')
  const day = Date.parse('2026-01-01T13:00:00Z')
  const base = {entity_id:job.vacuum,segments:[job.segment]}
  assert.deepEqual(segmentServiceData(job,settings,night,'Europe/Warsaw'),{...base,suction_level:0})
  assert.deepEqual(segmentServiceData({...job,mode:'both'},{...settings,quietSuction:1},night,'Europe/Warsaw'),{...base,suction_level:1})
  assert.deepEqual(segmentServiceData({...job,mode:'mop'},settings,night,'Europe/Warsaw'),base)
  assert.deepEqual(segmentServiceData(job,settings,day,'Europe/Warsaw'),base)
  assert.deepEqual(segmentServiceData(job,{...settings,quietEnabled:false},night,'Europe/Warsaw'),base)
})

test('Dreame catalog detects deleted segments and distinguishes another map and missing data', async () => {
  const {dreameMap,segmentProblem} = await import('../smart_cleaning/model.mjs')
  const entity = {state:'docked',attributes:{selected_map:'Floor',selected_map_id:7,rooms:{Floor:[{id:2,name:'Kitchen'}],Upstairs:[{id:2,name:'Office'}]}}}
  const map=dreameMap(entity)
  assert.deepEqual(map.segments,[{id:2,name:'Kitchen'}])
  const room={segment:2,segmentMap:'id:7'}
  assert.equal(segmentProblem(room,map),'')
  assert.match(segmentProblem(room,dreameMap({...entity,attributes:{...entity.attributes,selected_map_id:8,selected_map:'Upstairs'}})),/current Dreame map/)
  assert.match(segmentProblem(room,dreameMap({...entity,attributes:{...entity.attributes,rooms:{Floor:[]}}})),/missing/)
  assert.match(segmentProblem(room,dreameMap({state:'unavailable',attributes:entity.attributes})),/Waiting/)
  assert.equal(segmentProblem({segment:2},dreameMap(undefined)),'')
})

test('route estimates follow the manual queue and include departure preparation and inter-room dock cooldown', async () => {
  const {estimateRoute} = await import('../smart_cleaning/model.mjs')
  const data = blank()
  data.rooms=[{id:'one',segment:1},{id:'two',segment:2}]
  data.queue=data.rooms.map((room,index)=>makeJob({...room,name:room.id},'vacuum','manual','vacuum.robot',minute+index))
  const stats=data.rooms.map(room=>({roomId:room.id,mode:'vacuum',average:10*minute}))
  const route=estimateRoute(data,stats,{known:false},minute,'UTC',true,true,0,new Map())
  assert.deepEqual(route.visits.map(item=>item.roomId),['one','two'])
  assert.deepEqual(route.visits.map(item=>item.finish),[13.5*minute,29*minute])
  assert.equal(route.finish,29*minute)
  assert.equal(estimateRoute(data,stats.slice(0,1),{known:false},minute,'UTC',true,true,0,new Map()).finish,null)
})

test('fault statistics track elapsed time and completed room jobs without duplicating recent reports', async () => {
  const {recordFault,faultStatistics} = await import('../smart_cleaning/model.mjs')
  const data={...blank(),faults:[],completedCounts:{'vacuum.robot':5}}
  const event={entity_id:'vacuum.robot',error:'Tank full',code:86}
  assert.equal(recordFault(data,event,minute),true)
  assert.equal(recordFault(data,event,minute+500),undefined)
  data.completedCounts['vacuum.robot']=8
  recordFault(data,event,61*minute)
  recordFault(data,{entity_id:'vacuum.robot',low_water:'No water',code:4},62*minute)
  const rows=faultStatistics(data.faults,'vacuum.robot')
  assert.equal(rows[0].label,'Clean water empty')
  assert.equal(rows[0].averageJobs,null)
  assert.equal(rows[1].label,'Dirty water tank full')
  assert.equal(rows[1].averageJobs,3)
  assert.equal(rows[1].averageTime,60*minute)
})

test('native vacuum segment lookup splits Dreame composite identifiers and avoids mixing maps', async () => {
  const {nativeDreameMap,segmentProblem}=await import('../smart_cleaning/model.mjs')
  const result={segments:[{id:'1_2',name:'livingroom',group:'Downstairs'},{id:'1_3',name:'kitchen',group:'Downstairs'}]}
  const entity={state:'docked',attributes:{supported_features:28700}}
  const map=nativeDreameMap(result,entity)
  assert.deepEqual(map.segments,[{id:2,name:'livingroom'},{id:3,name:'kitchen'}])
  assert.equal(map.key,'index:1')
  assert.match(segmentProblem({segment:3,segmentMap:map.key},nativeDreameMap({segments:result.segments.slice(0,1)},entity)),/missing/)
  const multiple={segments:[...result.segments,{id:'2_2',name:'studio',group:'Upstairs'}]}
  assert.equal(nativeDreameMap(multiple,entity).known,false)
  assert.deepEqual(nativeDreameMap(multiple,{...entity,attributes:{selected_map_index:2}}).segments,[{id:2,name:'studio'}])
})

test('short presence counts in both rooms but blocks only where the filter is off', () => {
  const data = blank()
  Object.assign(data.settings,{enabled:true,start:'00:00',end:'00:00'})
  const filtered={...roomDefaults,id:'hall',segment:1,sensors:'binary_sensor.motion',ignoreShortPresence:true,enabled:true,activity:0,vacant:1}
  const normal={...filtered,id:'room',ignoreShortPresence:false}
  data.rooms=[filtered,normal]
  const motion={state:'off'}
  const states=new Map([['binary_sensor.motion',motion]])
  observe(data,states,minute)
  motion.state='on'
  observe(data,states,2*minute)
  assert.equal(rule(data,filtered,states,2*minute,'UTC').reason,'Ready')
  assert.equal(rule(data,normal,states,2*minute,'UTC').reason,'Motion or presence detected')
  motion.state='off'
  observe(data,states,2*minute+59_000)
  assert.equal(data.activity.hall.ms,59_000)
  assert.equal(data.activity.room.ms,59_000)
  assert.equal(data.activity.hall.vacantAt,minute)
  assert.equal(rule(data,filtered,states,2*minute+59_000,'UTC').reason,'Ready')
  motion.state='on'
  observe(data,states,3*minute)
  observe(data,states,3*minute+30_000)
  assert.equal(data.activity.hall.ms,89_000)
  observe(data,states,4*minute)
  assert.equal(rule(data,filtered,states,4*minute,'UTC').reason,'Motion or presence detected')
  motion.state='off'
  observe(data,states,4*minute)
  assert.equal(data.activity.hall.ms,119_000)
  assert.equal(data.activity.hall.vacantAt,4*minute)
})

test('room cleaning overrides follow the queued mode and quiet hours cap suction', async () => {
  const {segmentServiceData,modes} = await import('../smart_cleaning/model.mjs')
  assert.ok(modes.includes('vacuumThenMop'))
  const room={id:'hall',name:'Hall',segment:2,passes:3,suction:2,water:1}
  const job=makeJob(room,'vacuumThenMop','auto','vacuum.robot',minute)
  const base={entity_id:'vacuum.robot',segments:[2],repeats:3}
  assert.deepEqual(segmentServiceData(job,{},minute,'UTC'),{...base,suction_level:2,water_volume:1})
  assert.deepEqual(segmentServiceData({...job,mode:'vacuum'},{},minute,'UTC'),{...base,suction_level:2})
  assert.deepEqual(segmentServiceData({...job,mode:'mop'},{},minute,'UTC'),{...base,water_volume:1})
  assert.deepEqual(segmentServiceData(job,{quietEnabled:true,quietStart:'00:00',quietEnd:'00:00',quietSuction:0},minute,'UTC'),
    {...base,suction_level:0,water_volume:1})
})

test('resuming a room preserves verified vacancy, rebases on a later off transition and resets on missing data', async () => {
  const {resumeObservation} = await import('../smart_cleaning/model.mjs')
  const data = blank()
  const room = {...roomDefaults,id:'hall',sensors:'binary_sensor.motion,binary_sensor.presence',vacant:10}
  data.rooms=[room]
  const motion={state:'off',last_changed:new Date(minute).toISOString()}
  const presence={state:'off',last_changed:new Date(2*minute).toISOString()}
  const states=new Map([['binary_sensor.motion',motion],['binary_sensor.presence',presence]])
  data.activity.hall={vacantAt:2*minute,since:5*minute,occupancy:'vacant',ms:3*minute,lastAttempt:minute}
  resumeObservation(data,states,8*minute)
  assert.equal(data.activity.hall.vacantAt,2*minute)
  assert.equal(data.activity.hall.ms,3*minute)
  motion.last_changed=new Date(9*minute).toISOString()
  resumeObservation(data,states,12*minute)
  assert.equal(data.activity.hall.vacantAt,9*minute)
  motion.state='on'
  resumeObservation(data,states,13*minute)
  assert.equal(data.activity.hall.vacantAt,0)
  assert.equal(data.activity.hall.occupiedAt,0)
  assert.equal(data.activity.hall.lastAttempt,minute)
  motion.state='off'
  delete motion.last_changed
  resumeObservation(data,states,14*minute)
  assert.equal(data.activity.hall.vacantAt,14*minute)
})

test('room cleaning indicators use confirmed jobs and the Home Assistant day boundary', async () => {
  const {roomCleaningHistory}=await import('../smart_cleaning/model.mjs')
  const now=Date.parse('2026-01-03T00:15:00Z')
  const completed=(finishedAt,mode)=>({roomId:'hall',outcome:'completed',finishedAt:Date.parse(finishedAt),mode})
  const vacuum=completed('2026-01-02T22:45:00Z','vacuum')
  const mop=completed('2026-01-02T23:15:00Z','mop')
  const partial={...completed('2026-01-03T00:00:00Z','both'),outcome:'partial'}
  const result=roomCleaningHistory([partial,mop,vacuum],now,'Europe/Warsaw')
  assert.deepEqual(result.get('hall'),{cleanedToday:1,lastCleaning:mop.finishedAt,lastVacuum:vacuum.finishedAt,lastMop:mop.finishedAt})
})

test('room automation resumes when a timed pause expires and respects indefinite pauses', () => {
  const data=blank()
  Object.assign(data.settings,{enabled:true,start:'00:00',end:'00:00'})
  const room={...roomDefaults,id:'hall',segment:2,sensors:'binary_sensor.motion',enabled:true,vacant:0,activity:0,pausedUntil:3*minute}
  data.rooms=[room]
  const states=new Map([['binary_sensor.motion',{state:'off'}]])
  observe(data,states,minute)
  assert.equal(rule(data,room,states,2*minute,'UTC').reason,'Room automation paused')
  assert.equal(rule(data,room,states,3*minute,'UTC').reason,'Ready')
  room.pausedUntil=-1
  assert.equal(rule(data,room,states,100*minute,'UTC').reason,'Room automation paused')
  room.pausedUntil=null
  assert.equal(rule(data,room,states,100*minute,'UTC').reason,'Ready')
})

test('native area fallback targets exactly one segment on the matching map', async () => {
  const {mappedCleaningArea}=await import('../smart_cleaning/model.mjs')
  const map={key:'index:1'}
  assert.equal(mappedCleaningArea({salon:['1_2'],biuro:['2_2']},map,2),'salon')
  assert.equal(mappedCleaningArea({salon:['1_2','1_3']},map,2),undefined)
  assert.equal(mappedCleaningArea({salon:['1_2'],duplicate:['1_2']},map,2),undefined)
})

test('force quiet overrides daytime and room power, and native area cleaning can find a quiet control', async () => {
  const {nativeSuctionControl,segmentServiceData}=await import('../smart_cleaning/model.mjs')
  const job={vacuum:'vacuum.robot',segment:2,mode:'vacuum',suction:3}
  assert.equal(segmentServiceData(job,{forceQuiet:true},minute,'UTC').suction_level,0)
  assert.equal(segmentServiceData(job,{forceQuiet:false},minute,'UTC').suction_level,3)
  assert.equal(segmentServiceData({...job,mode:'mop'},{forceQuiet:true},minute,'UTC').suction_level,undefined)
  const fan={state:'docked',attributes:{fan_speed_list:['silent','standard'],fan_speed:'standard'}}
  const states=new Map([['vacuum.robot',fan],['select.robot_suction',{state:'turbo',attributes:{options:['quiet','turbo']}}]])
  assert.equal(nativeSuctionControl(states,job.vacuum,'',0).option,'silent')
  assert.equal(nativeSuctionControl(states,job.vacuum,'select.robot_suction',0).previous,'turbo')
})

test('suction discovery only selects an unambiguous control on the vacuum device', async () => {
  const {associatedSuctionEntity}=await import('../smart_cleaning/model.mjs')
  const entries=[{entity_id:'vacuum.robot',device_id:'robot'},
    {entity_id:'select.custom_name',translation_key:'suction_level',device_id:'robot'},
    {entity_id:'select.other_suction_level',device_id:'other'}]
  assert.equal(associatedSuctionEntity(entries,'vacuum.robot'),'select.custom_name')
  assert.equal(associatedSuctionEntity([...entries,{entity_id:'select.extra_suction_power',device_id:'robot'}],'vacuum.robot'),'')
})

test('recognized Dreame presets use Quiet for vacuuming and Low Energy for combined cleaning', async () => {
  const {dreameProfiles,resolveCleaningProfile}=await import('../smart_cleaning/model.mjs')
  const options=['Quick','Auto','Deep Clean','Quiet','Low Energy','AutoMop']
  assert.equal(dreameProfiles(options).autoMop,'AutoMop')
  assert.deepEqual(resolveCleaningProfile(options,'vacuum','',0),{option:'Quiet',usesQuietProfile:true})
  assert.deepEqual(resolveCleaningProfile(options,'both','Auto',0),{option:'Low Energy',usesQuietProfile:true})
  assert.deepEqual(resolveCleaningProfile(options,'both','Auto',null),{option:'Auto',usesQuietProfile:false})
  assert.deepEqual(resolveCleaningProfile(options,'vacuumThenMop','',0),{option:'Deep Clean',usesQuietProfile:false})
  assert.deepEqual(resolveCleaningProfile(['Auto','Quiet'],'both','Auto',0),{option:'Auto',usesQuietProfile:false})
})

test('grouped adjacent rooms share one command only when settings match and keep per-room outcomes', async () => {
  const {takeQueuedJob}=await import('../smart_cleaning/model.mjs')
  const rooms=[{id:'one',name:'One',segment:1},{id:'two',name:'Two',segment:2},{id:'three',name:'Three',segment:3,passes:2}]
  const queue=rooms.map(room=>({...makeJob(room,'vacuum','manual','vacuum.robot',minute),batchId:'group'}))
  const job=takeQueuedJob(queue)
  assert.deepEqual(job.members.map(member=>member.segment),[1,2])
  assert.equal(queue.length,1)
  const data=blank()
  data.active={...job,accepted:true,segmentRequested:true}
  completion(data,{entity_id:'vacuum.robot',completed:true,active_segments:[2,1],skipped_segments:[2],cleaning_time:12},2*minute)
  assert.deepEqual(data.history.map(record=>[record.roomId,record.outcome,record.duration,record.batchDuration]),
    [['one','completed',0,12*minute],['two','partial',0,12*minute]])
})

test('manual confirmation records the observed mode and original completion time once', async () => {
  const {canConfirmCleaning,confirmCleaning,finish,roomCleaningHistory,jobEstimate} = await import('../smart_cleaning/model.mjs')
  const data = blank()
  const vacuum = 'vacuum.dreame'
  const start = Date.parse('2026-12-05T16:00:00Z')
  const end = start+8*minute
  data.active = {...makeJob({id:'kitchen',name:'Kitchen',segment:2},'both','manual',vacuum,start),
    startedAt:start,runningMs:7.5*minute}
  const job = finish(data,'unverified','Robot stopped without a completion event',end)
  assert.equal(roomCleaningHistory(data.history,end,'Europe/Warsaw').has('kitchen'),false)
  assert.equal(canConfirmCleaning(job),true)
  confirmCleaning(data,job.id,'vacuum',end+minute)
  const room = roomCleaningHistory(data.history,end+minute,'Europe/Warsaw').get('kitchen')
  assert.equal(room.lastVacuum,end)
  assert.equal(room.lastMop,0)
  assert.equal(room.cleanedToday,1)
  assert.equal(job.requestedMode,'both')
  assert.equal(data.completedCounts[vacuum],1)
  assert.throws(()=>confirmCleaning(data,job.id,'both',end+minute))
  const stats = statistics(data.history)
  assert.equal(jobEstimate({...job,mode:'vacuum'},stats),7.5*minute)
  assert.equal(jobEstimate({...job,mode:'both'},stats),0)
  assert.equal(jobEstimate({...job,members:[job,{roomId:'hall'}]},stats),0)
})

test('three measured cleaning minutes count after a stable stop and preserve the previous room average',async()=>{
  const {settleStoppedJob,roomCleaningHistory}=await import('../smart_cleaning/model.mjs')
  const data=blank()
  const vacuum='vacuum.robot'
  const room={id:'kitchen',name:'Kitchen',segment:3}
  data.history.push({roomId:room.id,name:room.name,vacuum,mode:'vacuum',outcome:'completed',duration:8*minute,finishedAt:minute})
  data.active={...makeJob(room,'vacuum','manual',vacuum,2*minute),segmentRequested:true}
  progress(data,'cleaning',2*minute)
  progress(data,'returning',5*minute)
  assert.equal(settleStoppedJob(data,6*minute),false)
  progress(data,'docked',6*minute)
  assert.equal(settleStoppedJob(data,7*minute-1),false)
  assert.equal(settleStoppedJob(data,7*minute),true)
  const result=data.history[0]
  assert.equal(result.outcome,'completed')
  assert.equal(result.reason,'Completion inferred from cleaning time and robot status')
  assert.equal(result.duration,3*minute)
  assert.equal(result.priorAverage,8*minute)
  assert.equal(roomCleaningHistory(data.history,7*minute,'UTC').get(room.id).lastVacuum,6*minute)
  assert.equal(statistics(data.history)[0].samples,2)
})

test('fallback preserves uncertainty for short, grouped, interrupted or discontinuously observed runs',async()=>{
  const {settleStoppedJob,recordFault,vacuumInterrupted}=await import('../smart_cleaning/model.mjs')
  const vacuum='vacuum.robot'
  const stop={domain:'vacuum',service:'return_to_base',service_data:{entity_id:['vacuum.other',vacuum]}}
  for (const [scenario,outcome] of [
    ['short','unverified'],['group','unverified'],['unavailable','unverified'],
    ['pause','partial'],['external stop','partial'],['fault','partial'],
  ]) {
    const data={...blank(),completedCounts:{},faults:[]}
    const room={id:'kitchen',name:'Kitchen',segment:3}
    const job=makeJob(room,'vacuum','manual',vacuum,minute)
    data.active={...job,segmentRequested:true}
    progress(data,'cleaning',minute)
    if (scenario==='group') data.active.members=[job,makeJob({id:'hall',name:'Hall',segment:4},'vacuum','manual',vacuum,minute)]
    if (scenario==='unavailable') progress(data,'unavailable',5*minute)
    if (scenario==='pause') progress(data,'paused',5*minute)
    if (scenario==='external stop') {
      assert.equal(vacuumInterrupted(data.active,stop),true)
      assert.equal(vacuumInterrupted(data.active,{...stop,service_data:{entity_id:'vacuum.other'}}),false)
      data.active.stopRequested=true
    }
    if (scenario==='fault') recordFault(data,{entity_id:vacuum,error:'Tank full',code:86},5*minute)
    progress(data,'idle',scenario==='short'?4*minute-1:5*minute)
    assert.equal(settleStoppedJob(data,6*minute),true)
    assert.equal(data.history[0].outcome,outcome,scenario)
    assert.equal(statistics(data.history)[0].samples,0,scenario)
  }
})

test('a robot error suspends timing and a recovered run keeps the same room and accumulated duration',async()=>{
  const {canResumeAfterError,settleStoppedJob}=await import('../smart_cleaning/model.mjs')
  const data=blank()
  const vacuum='vacuum.robot'
  const job=makeJob({id:'living',name:'Living room',segment:3},'both','manual',vacuum,minute)
  data.active={...job,sentAt:minute,segmentRequested:true}
  const settings={resumeAfterError:true,timeout:30}
  progress(data,'cleaning',minute)
  progress(data,'error',2*minute)
  assert.equal(data.history.length,0)
  assert.equal(canResumeAfterError(data.active,'error',settings,3*minute),false)
  progress(data,'paused',4*minute)
  assert.equal(canResumeAfterError(data.active,'paused',settings,4*minute),true)
  assert.equal(canResumeAfterError({...data.active,stopRequested:true},'paused',settings,4*minute),false)
  assert.equal(canResumeAfterError({...data.active,resumeAttemptedAt:4*minute},'paused',settings,4*minute),false)
  progress(data,'cleaning',5*minute)
  assert.equal(canResumeAfterError(data.active,'cleaning',settings,5*minute),false)
  progress(data,'docked',8*minute)
  assert.equal(settleStoppedJob(data,9*minute),true)
  assert.equal(data.history[0].id,job.id)
  assert.equal(data.history[0].outcome,'completed')
  assert.equal(data.history[0].duration,4*minute)
})

test('Matter operational errors recognize water faults and clear states',async()=>{
  const {operationalFault,recordFault,settleStoppedJob}=await import('../smart_cleaning/model.mjs')
  assert.equal(operationalFault('Water tank empty').label,'Clean water empty')
  assert.equal(operationalFault('dirty_water_tank_full').label,'Dirty water tank full')
  for (const state of ['no_error','No error','unknown','unavailable',undefined]) assert.equal(operationalFault(state),null)
  const data={...blank(),completedCounts:{},faults:[]}
  const job=makeJob({id:'living',name:'Living room',segment:3},'both','manual','vacuum.robot',minute)
  data.active={...job,sentAt:minute,segmentRequested:true}
  progress(data,'cleaning',minute)
  const fault=operationalFault('water_tank_empty')
  data.active.operationalFaultLabel=fault.label
  recordFault(data,{entity_id:job.vacuum,error:fault.label,operationalKey:fault.key},2*minute)
  progress(data,'error',2*minute)
  progress(data,'docked',3*minute)
  settleStoppedJob(data,4*minute)
  assert.equal(data.faults[0].label,'Clean water empty')
  assert.equal(data.history[0].reason,'Clean water empty')
  assert.equal(data.history[0].outcome,'partial')
})

test('ratings can be set, edited and cleared only in the first 24 hours after completion',async () => {
  const {canRateCleaning,rateCleaning} = await import('../smart_cleaning/model.mjs')
  const finishedAt = Date.parse('2026-09-01T10:00:00Z')
  const deadline = finishedAt + 24 * 60 * minute
  const job = {id:'old',outcome:'completed',finishedAt}
  const failed = {id:'failed',outcome:'failed',finishedAt}
  const data = {...blank(),history:[job,failed]}
  assert.equal(canRateCleaning(job,finishedAt - 1),false)
  assert.equal(canRateCleaning(job,finishedAt),true)
  assert.equal(canRateCleaning(job,deadline - 1),true)
  assert.equal(canRateCleaning(job,deadline),false)
  assert.equal(canRateCleaning({...job,finishedAt:undefined},finishedAt),false)
  rateCleaning(data,'old','needed',finishedAt)
  assert.equal(job.rating,'needed')
  rateCleaning(data,'old','tooFrequent',deadline - 1)
  assert.throws(() => rateCleaning(data,'old','different',deadline - 1),/Invalid cleaning rating/)
  assert.throws(() => rateCleaning(data,'failed','needed',finishedAt),/Only completed/)
  assert.throws(() => rateCleaning(data,'old',null,deadline),/24 hours/)
  assert.throws(() => rateCleaning(data,'old','needed',deadline + 1),/24 hours/)
  assert.equal(job.rating,'tooFrequent')
  rateCleaning(data,'old',null,deadline - 1)
  assert.deepEqual(job,{id:'old',outcome:'completed',finishedAt})
})

test('planning suggests small changes for measured automatic runs and protects needed runs',async () => {
  const {cleaningPlanning,applyCleaningSuggestion} = await import('../smart_cleaning/model.mjs')
  const now = Date.parse('2026-09-01T10:00:00Z')
  const hour = 60 * minute
  const room = {...roomDefaults,id:'kitchen'}
  const vacuum = 'vacuum.robot'
  const run = (rating,interval,activity,extra) => ({
    roomId:room.id,source:'auto',mode:room.mode,vacuum,outcome:'completed',
    finishedAt:now - hour,rating,planning:{interval,activity},...extra,
  })
  const history = [
    run('tooFrequent',24.2,15.2),run('tooFrequent',25,16),
    run('needed',48,32),run('needed',24,15,{source:'manual'}),
    run('needed',24,15,{mode:'mop'}),run('needed',24,15,{vacuum:'vacuum.other'}),
    run('needed',24,15,{finishedAt:now - 91 * 24 * hour}),
  ]
  const [plan] = cleaningPlanning([room],history,vacuum,now)
  assert.deepEqual(plan.counts,{needed:3,tooFrequent:2})
  assert.equal(plan.automatic,3)
  assert.deepEqual(plan.suggestions,[
    {key:'interval',current:24,proposed:26,delayed:2,kept:1,measured:3},
    {key:'activity',current:15,proposed:17,delayed:2,kept:1,measured:3},
  ])
  const data = {...blank(),rooms:[room],history,settings:{vacuum}}
  const change = {id:room.id,key:'interval',current:24,proposed:26}
  assert.throws(() => applyCleaningSuggestion(data,{...change,proposed:720},now),/suggestion changed/)
  applyCleaningSuggestion(data,change,now)
  assert.equal(room.interval,26)
  assert.equal(room.activity,15)
  assert.throws(() => applyCleaningSuggestion(data,change,now),/suggestion changed/)
  const [conflicting] = cleaningPlanning([room],[...history,run('needed',26,15.5)],vacuum,now)
  assert.deepEqual(conflicting.suggestions,[])
})

test('older dispatches can inform the interval but never the activity threshold',async () => {
  const {cleaningPlanning} = await import('../smart_cleaning/model.mjs')
  const room = {...roomDefaults,id:'kitchen'}
  const vacuum = 'vacuum.robot'
  const now = Date.parse('2026-09-01T10:00:00Z')
  const hour = 60 * minute
  const history = [120,96,72,24].map((ago,index) => ({
    roomId:room.id,source:'auto',mode:room.mode,vacuum,outcome:'completed',
    rating:[undefined,'tooFrequent','tooFrequent','needed'][index],
    sentAt:now-ago*hour,finishedAt:now-ago*hour+minute,
  })).reverse()
  assert.deepEqual(cleaningPlanning([room],history,vacuum,now)[0].suggestions,[
    {key:'interval',current:24,proposed:25,delayed:2,kept:1,measured:3},
  ])
})

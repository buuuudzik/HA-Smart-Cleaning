import {roomIcon,roomIcons} from './dashboard-card.js'
import {mountPlan,resetPlan} from './plan.js'
import {frontendLanguage,supported,translate} from './locale.js'

const icons = {
  vacuum:'M5 8h14a2 2 0 0 1 2 2v3a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3v-3a2 2 0 0 1 2-2Zm2 8v2m10-2v2M9 12h6',
  vacuumMop:'M5 12h14v4a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2Zm2 6v2m10-2v2M15 7a3 3 0 0 1-6 0c0-1.6 3-5 3-5s3 3.4 3 5Z',
  pause:'M9 5v14m6-14v14',
  play:'m8 5 12 7-12 7z',
  stop:'M6 6h12v12H6z',
  dock:'m3 11 9-7 9 7M5 10v10h14V10m-9 10v-6h4v6',
  robot:'M6 4h12a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3Zm2 9h8m-7 3h6m-5-8h4',
  rooms:'M3 3h18v18H3zM3 12h9m0-9v5m0 8v5',
  list:'M8 6h13M8 12h13M8 18h13M3 6h1m-1 6h1m-1 6h1',
  clock:'M12 8v5l3 2m6-3a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
  settings:'M3 6h18M3 12h18M3 18h18M8 3v6m8 0v6m-6 0v6',
  help:'M9 9a3 3 0 1 1 4 2.8c-1 .4-1 1.2-1 2.2m0 3h.01M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z',
  check:'m4 12 5 5L20 6',
  plus:'M12 5v14M5 12h14',
  coffee:'M3 5h14v6a6 6 0 0 1-6 6H9a6 6 0 0 1-6-6Zm14 1h2a2 2 0 0 1 0 4h-2M3 21h18',
}
const icon = name => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icons[name]}"/></svg>`
const escape = value => String(value ?? '').replace(/[&<>"']/g,char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[char])
const node = id => document.getElementById(id)
const tabs = [
  ['overview','Overview','robot'],['rooms','Rooms','rooms'],['floor','Floor plan','rooms'],['queue','Queue','list'],
  ['history','History & logs','clock'],['widgets','Dashboard cards','rooms'],['settings','Settings','settings'],['guide','Guide','help'],
]
const modes = ['vacuum','mop','both','vacuumThenMop','quick','quiet','lowEnergy','autoMop']
const results = ['completed','partial','unverified','failed']
const chosen = new Set()
let current = 'overview', sub = 'History', mode, roomFilter = '', resultFilter = '', logFilter = ''
let model, edit, online = false, language = 'en', refreshRunning = false, sending = false
let preference = localStorage.getItem('smart-cleaning-language') || 'auto'
const progressDetailsKey = 'smart-cleaning-room-progress-details'
let showRoomProgressDetails = localStorage.getItem(progressDetailsKey) === '1'
const expandedRoomMeters = new Map()
let messageTimer, widgetRoom
let queueDraft = []
const t = key => escape(translate(key,language))
const date = value => value ? escape(new Intl.DateTimeFormat(language,{dateStyle:'short',timeStyle:'short',timeZone:model?.timezone}).format(value)) : '—'
const duration = value => value > 0 ? new Intl.NumberFormat(language,{maximumFractionDigits:1}).format(value/60000)+' min' : '—'

function notify(message) {
  const box = node('feedback')
  box.textContent = translate(message,language)
  box.hidden = false
  clearTimeout(messageTimer)
  messageTimer = setTimeout(() => {box.hidden = true},7000)
}

function languageFor() {
  const detected = frontendLanguage(window) || model?.language
  return supported(preference === 'auto' ? detected : preference) || 'en'
}
function header() {
  document.documentElement.lang = language
  node('brand').innerHTML = icon('robot')+' Smart Cleaning'
  node('connection').dataset.online = online
  node('connection').innerHTML = (online ? icon('check') : icon('robot'))+t(online ? 'Connected' : 'Offline')
  const button = ([key,label,glyph]) => `<button data-tab="${key}" ${current===key?'aria-current="page"':''} title="${t(label)}" aria-label="${t(label)}">${icon(glyph)}${key==='guide'?'':t(label)}</button>`
  node('nav').innerHTML = tabs.slice(0,-2).map(button).join('')+'<div class="nav-end">'+tabs.slice(-2).map(button).join('')+'</div>'
}

function option(value,label,selected) {
  return `<option value="${escape(value)}"${value===selected?' selected':''}>${label}</option>`
}
function options(values,selected) {
  return values.map(value => option(value,t(value),selected)).join('')
}
function select(name,values,selected) {
  return `<select name="${name}">${options(values,selected)}</select>`
}
function input(name,value,type='text',extra='') {
  return `<input name="${name}" type="${type}" value="${escape(value)}" ${extra}>`
}
function field(name,control,full=false) {
  return `<label class="${full?'full':''}"><span>${t(name)}</span>${control}</label>`
}
function checkbox(name,value,label) {
  return `<label class="check"><input name="${name}" type="checkbox" ${value?'checked':''}>${t(label)}</label>`
}
function entityOptions(domain) {
  return model.entities.filter(entity => entity.id.startsWith(domain+'.')).map(entity =>
    option(entity.id,escape([entity.name,entity.state].filter(Boolean).join(' · ')))).join('')
}
function action(label,attrs='',glyph='') {
  return `<button type="button" ${attrs}>${glyph?icon(glyph):''}${t(label)}</button>`
}

function meter(label,elapsed,target,remaining,roomMeter) {
  const minutes = value => new Intl.NumberFormat(language).format(Math.ceil(value/60000))+' min'
  const value = remaining ? minutes(target-elapsed) : t('Ready')
  const details = roomMeter ? expandedRoomMeters.get(roomMeter) ?? showRoomProgressDetails : true
  const heading = roomMeter
    ? `<button type="button" class="meter-toggle" data-meter="${escape(roomMeter)}" aria-expanded="${details}"
      aria-controls="progress-${escape(roomMeter)}" aria-label="${t(label)} · ${value} · ${t('Toggle progress details')}">${value}</button>`
    : `<strong>${value}</strong>`
  return `<div class="rule-meter" data-ready="${!remaining}"><div class="meter-label"><span>${t(label)}</span>${heading}</div>
    <progress aria-label="${t(label)}" max="${target || 1}" value="${target ? elapsed : 1}"></progress>
    <small${roomMeter ? ` id="progress-${escape(roomMeter)}"` : ''}${details?'':' hidden'}>${minutes(elapsed)} / ${minutes(target)}</small></div>`
}
function confirmCleaningActions(item) {
  if (!item.canConfirm) return ''
  return `<div class="history-confirmation" role="group" aria-label="${t('Confirm what the robot completed')}">
    <small>${t('Confirm what the robot completed')}</small>
    <div class="actions">${['vacuum','mop','both'].map(mode =>
    action(mode,'data-confirm-cleaning="'+escape(item.id)+'" data-confirm-mode="'+mode+'"')).join('')}</div></div>`
}
const cleaningRatings = {needed:'Needed',tooFrequent:'Too frequent / unnecessary'}

function cleaningRatingActions(item) {
  if (item.outcome !== 'completed') return '—'
  const rating = cleaningRatings[item.rating]
  const saved = rating ? `<small class="saved-cleaning-rating">${t(rating)}</small>` : ''
  if (!item.canRate) return saved || '—'
  const attrs = `data-rate-cleaning="${escape(item.id)}"`
  return `${saved}<details class="cleaning-rating-menu" data-rating-for="${escape(item.id)}">
    <summary class="button">${t('Rate')}</summary>
    <div class="actions cleaning-ratings" role="group" aria-label="${t('Rate cleaning need')}">
      ${Object.entries(cleaningRatings).map(([rating,label]) =>
        action(label,`${attrs} data-rating="${rating}" aria-pressed="${item.rating===rating}"`,rating==='needed'?'check':'clock')).join('')}
      ${item.rating ? action('Clear rating',`${attrs} data-rating=""`) : ''}
    </div>
  </details>`
}
function jobProgress(job) {
  if (!job?.startedAt) return ''
  const elapsed = (job.runningMs || 0)+(job.runningAt?Math.max(0,Date.now()-job.runningAt):0)
  const timing = `<p>${t('Duration')} · ${duration(elapsed)}${job.average ? ` · ${t(job.members?'Estimated group duration':'Average duration')} ${duration(job.average)}` : ''}</p>`
  if (!job.average) return timing+`<small>${t('No measured runs for this estimate yet')}</small>`
  if (elapsed >= job.average) return timing+`<small>${t('Taking longer than estimated')}</small>`
  return timing+meter('Estimated time remaining',elapsed,job.average,true)
}
function setup() {
  const missing = model.rooms.some(room => room.segmentProblem)
  const settings = model.settings
  const needsMode = !settings.vacuum || !settings.modeEntity || !model.availableModes.length
  if (!missing && !needsMode) return ''
  return `<section class="panel"><h2>${t('Finish Dreame setup')}</h2>
  ${needsMode ? `<p>${t('Choose the Dreame cleaning mode entity and map at least one mode.')}</p>${action('Configure robot','data-tab="settings"','settings')}` : ''}
  ${missing ? `<p>${t('Imported rooms need a segment from the Dreame map.')}</p>${action('Assign room segments','data-tab="rooms"','rooms')}` : ''}</section>`
}
const schedulePending = new Set()

function schedule() {
  const {enabled,start,end,forceQuiet} = model.settings
  const robot = model.connected ? model.robot : 'Offline'
  const moving = robot === 'cleaning' || robot === 'returning'
  const controls = [[robot==='paused'?'start':'pause',robot==='paused'?'Resume cleaning':'Pause cleaning',robot==='paused'?'play':'pause'],
    ['stop','Stop cleaning','stop'],['return_to_base','Return to dock','dock']]
  return `<section class="panel overview-controls">
    <div class="overview-status">
      <span class="robot-state ${moving?'in-motion':''}">${icon('robot')} <strong>${robot ? t(robot) : '—'}</strong></span>
      ${model.operationalFault ? `<span class="tag warn" role="status">${t(model.operationalFault)}</span>` : ''}
      <div class="actions robot-controls" role="group" aria-label="${t('Vacuum controls')}">
        ${controls.map(([service,label,glyph])=>action(label,
          `data-robot-control="${service}" ${model.robotControls?.includes(service)?'':'disabled'}`,glyph)).join('')}
      </div>
      <span class="overview-queue" aria-label="${t('Pending')}: ${model.queue.length}">${icon('list')} ${t('Pending')} <strong>${model.queue.length}</strong></span>
    </div>
    <div class="overview-schedule">
      <label class="overview-switch">
        <input id="schedule-enabled" data-schedule="enabled" type="checkbox" role="switch" ${enabled?'checked':''} ${schedulePending.has('enabled')?'disabled':''}>
        <span>${t('Automatic cleaning')}</span>
      </label>
      <label class="overview-switch">
        <input id="schedule-forceQuiet" data-schedule="forceQuiet" type="checkbox" role="switch" ${forceQuiet?'checked':''} ${schedulePending.has('forceQuiet')?'disabled':''}>
        <span>${t('Force quiet cleaning')}</span>
      </label>
      <div class="overview-hours" role="group" aria-label="${t('Automation schedule')}">
        ${icon('clock')}
        <input id="schedule-start" data-schedule="start" type="time" aria-label="${t('Start time')}" value="${escape(start)}" ${schedulePending.has('start')?'disabled':''}>
        <span aria-hidden="true">–</span>
        <input id="schedule-end" data-schedule="end" type="time" aria-label="${t('End time')}" value="${escape(end)}" ${schedulePending.has('end')?'disabled':''}>
      </div>
    </div>
  </section>`
}

async function changeSchedule(control) {
  const key=control.dataset.schedule
  if (schedulePending.has(key)) return
  const toggle=control.type==='checkbox'
  const value=toggle ? control.checked : control.value
  if (value === model.settings[key]) return
  if (!toggle && !value) {
    control.value=model.settings[key]
    return
  }
  schedulePending.add(key)
  const fields = () => document.querySelectorAll(`[data-schedule="${key}"]`)
  for (const field of fields()) {
    field.disabled=true
    if (toggle) field.checked=value
  }
  try {
    const response=await fetch('api/action',{
      method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({action:'schedule',value:{[key]:value}}),
    })
    if (!response.ok) throw new Error((await response.json()).error)
    model.settings[key]=value
  } catch (error) {
    notify(error.message || 'Could not save schedule')
  } finally {
    schedulePending.delete(key)
    for (const field of fields()) {
      if (toggle) field.checked=model.settings[key]
      else field.value=model.settings[key]
      field.disabled=false
    }
    void refresh()
  }
}

function timeSince(timestamp) {
  if (!timestamp) return '—'
  const minutes=Math.floor(Math.max(0,Date.now()-timestamp)/60000)
  const hours=Math.floor(minutes/60), days=Math.floor(hours/24)
  const value=days || hours || minutes
  return new Intl.NumberFormat(language,{style:'unit',unit:days?'day':hours?'hour':'minute'}).format(value)
}

function roomPauseControls(room) {
  if (room.paused) {
    const until=room.pausedUntil === -1 ? t('Until resumed') : t('Paused until')+' '+date(room.pausedUntil)
    return `<div class="room-pause"><small>${until}</small>
      ${action('Resume automation','data-resume-room="'+room.id+'"','check')}</div>`
  }
  if (!room.enabled) return ''
  return `<details class="room-pause"><summary>${t('Pause automation')}</summary>
    <div class="actions"><select aria-label="${t('Pause duration')}">
      ${[[30,'30 minutes'],[60,'1 hour'],[120,'2 hours'],[480,'8 hours'],[1440,'24 hours'],['forever','Until resumed']]
        .map(([value,label])=>option(value,t(label),60)).join('')}
    </select>${action('Pause','data-pause-room="'+room.id+'"','clock')}</div></details>`
}

function quickRoomActions(room) {
  const button = (label,mode,glyph,primary=false) => {
    const reason = room.segmentProblem || (!model.settings.vacuum || !model.settings.modeEntity || !model.availableModes.includes(mode)
      ? 'Configure the selected cleaning mode in Settings' : '')
    return `<button type="button" class="${primary?'primary':''}" data-clean-room="${escape(room.id)}"
      data-clean-mode="${escape(mode)}" aria-label="${t(label)}"
      title="${t(label)}${reason?' · '+t(reason):''}" ${reason?'disabled':''}>${icon(glyph)}</button>`
  }
  return `<div class="actions room-quick-actions" role="group" aria-label="${t('Cleaning mode')} · ${escape(room.name)}">
    ${button('Vacuum now','vacuum','vacuum',true)}
    ${button('Vacuum and mop','both','vacuumMop')}
    ${button('Start room default',room.mode,'play')}
  </div>`
}

function roomCleaningStatus(room, active) {
  const waiting=model.queue.map((job,index)=>({job,index})).filter(({job})=>job.roomId===room.id)
  if (!active && !waiting.length) return ''
  const moving=active?.startedAt && (model.robot==='cleaning' || model.robot==='returning')
  const status=active?.startedAt
    ? model.robot==='returning' ? 'Robot returning' : model.robot==='paused' ? 'Robot paused' : active.members ? 'Part of active cleaning group' : 'Cleaning now'
    : active?.accepted ? 'Command accepted — waiting for the robot to start' : 'Waiting for robot confirmation'
  return `<div class="room-job-status">
    ${active?`<div class="room-job-active"><strong class="robot-state ${moving?'in-motion':''}">${icon('robot')}${t(status)}</strong>
      <small>${t(active.mode)}${active.profile?' · '+escape(active.profile):''}</small>
      ${active.startedAt && !active.members?jobProgress(active):''}</div>`:''}
    ${waiting.map(({job,index})=>`<div class="room-job-waiting">
      <strong>${icon('list')}${t('In queue')} #${index+1}</strong><small>${t(job.mode)}</small>
    </div>`).join('')}
  </div>`
}
const openRoomAverages = new Set()
document.addEventListener('toggle',event=>{
  const id=event.target.dataset?.roomAverages
  if (id && event.target.isConnected) {
    if (event.target.open) openRoomAverages.add(id)
    else openRoomAverages.delete(id)
  }
},true)
function roomCard(room,pick) {
  const active=(model.active?.roomId===room.id || model.active?.members?.some(member=>member.roomId===room.id)) ? model.active : null
  const segmentLabel = !pick || room.segmentProblem
    ? room.segment === null ? t('Set a Dreame segment ID') : t('Map segment ID')+' #'+room.segment
    : ''
  const mapLabel = [escape(room.robotName),segmentLabel].filter(Boolean).join(' · ')
  return `<article class="room"><div class="room-title">
    ${pick ? `<label><input type="checkbox" data-room="${room.id}" ${room.segmentProblem?'disabled':''} ${chosen.has(room.id)?'checked':''}>${roomIcon(room.icon)}<strong>${escape(room.name)}</strong></label>` : `<h3 class="room-name">${roomIcon(room.icon)}${escape(room.name)}</h3>`}
    <span class="tag">${t(room.occupancy)}</span></div>
    ${roomCleaningStatus(room,active)}
    ${active?'':`<p class="muted">${t(room.rule.reason)}</p>`}
    ${pick && room.segmentProblem ? `<div class="actions">${action('Assign segment','data-edit="'+room.id+'"','rooms')}</div>` : ''}
    ${mapLabel ? `<small>${mapLabel}</small>` : ''}
    <div class="rule-meters">${Object.entries(room.progress).map(([key,{elapsed,target}]) =>
      meter({activity:'Room use remaining',vacancy:'Vacancy time remaining',interval:'Time until next attempt'}[key],elapsed,target,target>elapsed,room.id+'-'+key)).join('')}</div>
    <dl class="room-cleaning-summary">
    <div><dt>${t('Cleanings today')}</dt><dd><strong>${room.cleanedToday ?? 0}</strong></dd></div>
    <div><dt>${t('Since last cleaning')}</dt><dd data-last-cleaning="${room.lastCleaning ?? 0}" title="${date(room.lastCleaning)}">${escape(timeSince(room.lastCleaning))}</dd></div>
    <div><dt>${t('Last vacuumed')}</dt><dd>${date(room.lastVacuum)}</dd></div>
    <div><dt>${t('Last mopped')}</dt><dd>${date(room.lastMop)}</dd></div></dl>
    ${room.averages?.length ? `<details data-room-averages="${escape(room.id)}"${openRoomAverages.has(room.id)?' open':''}><summary>${t('Average cleaning times')}</summary>
      <dl class="room-cleaning-summary">${room.averages.map(row=>`<div><dt>${t(row.mode)}</dt><dd>${duration(row.average)} <small title="${t('Measured runs')}">(${row.samples})</small></dd></div>`).join('')}</dl></details>` : ''}
    ${pick?quickRoomActions(room):''}
    ${roomPauseControls(room)}
    ${pick?'':`<div class="actions">${action('Edit','data-edit="'+room.id+'"','settings')}${action('Remove','data-remove="'+room.id+'"')}</div>`}</article>`
}
function selectedRooms() {
  return model.rooms.filter(room => chosen.has(room.id) && !room.segmentProblem)
}
function availableModes() {
  return model.availableModes.length ? model.availableModes : ['vacuum','mop','both']
}
function queueOrderRows() {
  const rooms=new Map(model.rooms.map(room=>[room.id,room.name]))
  return queueDraft.map((id,index)=>{
    const name=escape(rooms.get(id))
    const arrow=(direction,label,symbol,disabled)=>`<button type="button" class="queue-move"
      data-draft-room="${escape(id)}" data-draft-direction="${direction}" aria-label="${t(label)} · ${name}"
      title="${t(label)}" ${disabled?'disabled':''}>${symbol}</button>`
    return `<li><div class="queue-order-row"><strong>${name}</strong><div class="actions">
      ${arrow(-1,'Move up','↑',index===0)}${arrow(1,'Move down','↓',index===queueDraft.length-1)}
    </div></div></li>`
  }).join('')
}

function openQueueOrder(rooms) {
  queueDraft=[...rooms].sort((a,b)=>b.priority-a.priority).map(room=>room.id)
  node('queue-order-list').innerHTML=queueOrderRows()
  node('queue-group-rooms').checked=true
  node('queue-order').showModal()
}

function moveQueueDraft(id,direction) {
  const index=queueDraft.indexOf(id)
  const next=index+direction
  if (index<0 || next<0 || next>=queueDraft.length) return
  queueDraft.splice(index,1)
  queueDraft.splice(next,0,id)
  const list=node('queue-order-list')
  list.innerHTML=queueOrderRows()
  const buttons=[...list.querySelectorAll('[data-draft-room]')].filter(button=>button.dataset.draftRoom===id && !button.disabled)
  const focus=buttons.find(button=>Number(button.dataset.draftDirection)===direction) ?? buttons[0]
  focus?.focus()
}

function queueToolbar() {
  const values=availableModes()
  if (!values.includes(mode)) {
    mode=values.includes('both') ? 'both' : values[0]
  }
  const count=selectedRooms().length
  return `<div class="queue-toolbar">
    <div class="queue-selection" aria-live="polite">
      <span class="queue-selection-icon">${icon('rooms')}</span>
      <span><strong>${t('Selected rooms')}</strong><span class="queue-count" id="queue-count">${count}</span></span>
    </div>
    <div class="queue-controls">
      ${field('Cleaning mode',select('mode',values,mode))}
      <label class="queue-quiet"><input data-schedule="forceQuiet" type="checkbox" ${model.settings.forceQuiet?'checked':''} ${schedulePending.has('forceQuiet')?'disabled':''}>
        <span>${t('Force quiet cleaning')}</span></label>
      ${action('Add to queue','id="enqueue" class="primary"'+(count?'':' disabled'),'plus')}
    </div>
  </div>`
}
let showSceneDetails = false
function cleaningScenes() {
  const rooms=new Map(model.rooms.map(room=>[room.id,room]))
  return `<section class="panel cleaning-scenes">
    <div class="room-title"><h2>${t('Cleaning scenes')}</h2><div class="actions">
      ${model.scenes.length ? action(showSceneDetails?'Hide scene details':'Show scene details',
        `id="scene-details" aria-controls="scene-list" aria-expanded="${showSceneDetails}"`,'list') : ''}
      ${action('New scene','id="scene-new"','plus')}
    </div></div>
    ${model.scenes.length ? `<div id="scene-list">${pagedList('scenes',model.scenes,itemName,items=>
      `<div class="scene-grid${showSceneDetails?'':' scene-grid-compact'}">${items.map(({item:scene})=>{
      const available=scene.ids.every(id=>rooms.has(id) && !rooms.get(id).segmentProblem) && model.availableModes.includes(scene.mode)
      if (!showSceneDetails) return `<button type="button" class="scene-shortcut" data-scene-run="${escape(scene.id)}"
        aria-label="${t('Run scene')} · ${escape(scene.name)}" ${available?'':'disabled title="'+t('Check the rooms and mode in this scene.')+'"'}>
        ${icon('play')}<span>${escape(scene.name)}</span></button>`
      return `<article class="scene-card"><h3>${escape(scene.name)}</h3>
        <p class="muted">${t(scene.mode)} · ${scene.ids.map(id=>rooms.has(id)?escape(rooms.get(id).name):t('Missing room')).join(' → ')}</p>
        ${available?'':`<p class="warn">${t('Check the rooms and mode in this scene.')}</p>`}
        <div class="actions">
          ${action('Run scene',`class="primary" data-scene-run="${escape(scene.id)}" ${available?'':'disabled'}`,'robot')}
          ${action('Edit',`data-scene-edit="${escape(scene.id)}"`,'settings')}
        </div></article>`
    }).join('')}</div>`)}</div>` : `<p class="muted">${t('Save a set of rooms and a cleaning mode to run it with one click.')}</p>`}
    <dialog id="scene-editor" class="queue-order-dialog" aria-labelledby="scene-title"></dialog>
  </section>`
}

function openScene(scene) {
  const selected=scene?.ids ?? selectedRooms().map(room=>room.id)
  const ids=[...new Set([...selected,...model.rooms.map(room=>room.id)])]
  const choices=availableModes()
  const selectedMode=scene?.mode ?? mode ?? (choices.includes('both')?'both':choices[0])
  node('scene-editor').innerHTML=`<form id="scene-form" data-id="${escape(scene?.id)}">
    <h2 id="scene-title">${t(scene?'Edit scene':'New scene')}</h2>
    <div class="fields">
    ${field('Scene name',input('name',scene?.name,'text','required maxlength="100"'))}
    ${field('Cleaning mode',select('mode',choices,selectedMode))}
    </div>
    <strong>${t('Room cleaning order')}</strong>
    <ol class="scene-rooms">${ids.map(id=>{
      const room=model.rooms.find(room=>room.id===id)
      if (!room) return ''
      const name=escape(room.name)
      const move=(direction,label,symbol)=>`<button type="button" class="queue-move" data-scene-move="${direction}"
        aria-label="${t(label)} · ${name}">${symbol}</button>`
      return `<li><div class="queue-order-row"><label><input name="rooms" type="checkbox" value="${escape(id)}"
        ${selected.includes(id)?'checked':''}> ${name}</label>
        <div class="actions">${move(-1,'Move up','↑')}${move(1,'Move down','↓')}</div></div></li>`
    }).join('')}</ol>
    ${checkbox('groupRooms',scene?.groupRooms ?? true,'Group rooms in a single robot job')}
    <p class="warn" id="scene-error" role="status" hidden></p>
    <div class="actions scene-form-actions">
      <button class="primary">${icon('check')}${t('Save')}</button>
      ${action('Cancel','id="scene-cancel"')}
      ${scene?action('Remove',`data-scene-remove="${escape(scene.id)}"`):''}
    </div></form>`
  node('scene-editor').showModal()
}
function sceneError(message) {
  const field=node('scene-error')
  if (!field) return notify(message)
  field.textContent=translate(message,language)
  field.hidden=false
}

function overview() {
  return `${schedule()}
  ${setup()}
  ${cleaningScenes()}
  ${model.active?.startedAt ? `<section class="panel"><h2>${t('Cleaning now')} · ${escape(model.active.name)}</h2>${jobProgress(model.active)}</section>` : ''}
  ${model.rooms.length ? `<section class="panel"><h2>${t('Select rooms to clean')}</h2>
  ${roomList('overview-rooms',true)}
  ${queueToolbar()}
  <dialog id="queue-order" class="queue-order-dialog" aria-labelledby="queue-order-title">
    <h2 id="queue-order-title">${t('Room cleaning order')}</h2>
    <p class="muted">${t('The robot will clean these rooms in the order shown.')}</p>
    <ol id="queue-order-list"></ol>
    <label class="queue-group"><input id="queue-group-rooms" type="checkbox" checked aria-describedby="queue-group-hint">
      <strong>${t('Group rooms in a single robot job')}</strong></label>
    <p id="queue-group-hint" class="muted">${t('Rooms with matching settings can share one cycle. The robot decides when to dock.')}</p>
    <div class="actions">${action('Cancel','id="queue-order-cancel"')}${action('Add to queue','id="queue-order-confirm" class="primary"','plus')}</div>
  </dialog></section>` :
  `<p>${t('Add a room to get started.')}</p>${action('Add room','data-tab="rooms"','plus')}`}`
}

function segmentOptions(segment) {
  const selected=model.segments.some(item=>String(item.id)===String(segment)) ? String(segment) : ''
  return option('',t('Choose a map room'),selected)+model.segments.map(item=>
    option(String(item.id),escape((item.name || '')+' #'+item.id),selected)).join('')
}
function segmentMessage() {
  return [escape(model.map.name),model.segments.length ? '' : t('Dreame has not provided a room list for the active map.')].filter(Boolean).join(' · ')
}

function sensorIds(value) {
  return [...new Set((value ?? '').split(/[\s,]+/).filter(Boolean))]
}

function sensorRows(value) {
  const ids=sensorIds(value)
  if (!ids.length) return `<li class="muted">${t('No presence sensors added')}</li>`
  const entities=new Map(model.entities.map(entity=>[entity.id,entity]))
  return ids.map(id=>{
    const entity=entities.get(id)
    return `<li class="sensor-row"><div><strong>${escape(entity?.name || id)}</strong>
      ${entity?.name ? `<small>${escape(id)}</small>` : ''}</div>
      <span class="tag">${t(entity?.state ?? 'unknown')}</span>
      <button type="button" class="sensor-remove" data-remove-sensor="${escape(id)}"
        aria-label="${t('Remove')} ${escape(entity?.name || id)}" title="${t('Remove')}"><span aria-hidden="true">×</span></button></li>`
  }).join('')
}

function changeSensors(id,remove=false) {
  const picker=node('sensor-pick')
  if (!id) return
  if (!remove && !/^(binary_sensor|switch)\.[a-z0-9_]+$/.test(id)) return notify('Choose or enter a valid presence entity')
  const stored=node('room-form').elements.sensors
  const ids=sensorIds(stored.value)
  if (!remove && ids.includes(id)) {
    picker.value=''
    picker.focus()
    return notify('Entity already added')
  }
  stored.value=(remove ? ids.filter(item=>item!==id) : [...ids,id]).join(', ')
  node('sensor-list').innerHTML=sensorRows(stored.value)
  if (!remove) picker.value=''
  picker.focus()
}

function roomIconPicker(selected) {
  const choice=Object.hasOwn(roomIcons,selected) ? selected : 'room'
  return `<fieldset class="room-icon-picker full"><legend>${t('Room icon')}</legend>
    <div>${Object.entries(roomIcons).map(([key,[label]])=>`<label class="icon-choice" title="${t(label)}">
      <input type="radio" name="icon" value="${key}" aria-label="${t(label)}" ${key===choice?'checked':''}>
      <span>${roomIcon(key)}</span></label>`).join('')}</div>
  </fieldset>`
}

function roomEditor() {
  const room = edit
  const level = (key,values) => `<select name="${key}">${option('',t('Use robot default'),String(room[key] ?? ''))}
    ${values.map(([value,label])=>option(String(value),t(label),String(room[key]))).join('')}</select>`
  const roomModes=modes.filter(key=>key===room.mode || availableModes().includes(key))
  const number = (name,min,max) => input(name,room[name],'number',`required min="${min}" max="${max}"`)
  const explain = (id,label,control,help,full=false) =>
    `<div class="room-field ${full?'full':''}">${field(label,control.replace(/^<(input|select) /,`<$1 aria-describedby="room-help-${id}" `))}
    <small id="room-help-${id}">${t(help)}</small></div>`
  return `<form class="panel" id="room-form"><p class="muted">${t('Room setup summary')}</p><div class="fields room-fields">
    ${roomIconPicker(room.icon)}
    ${explain('name','Room display name',input('name',room.name,'text','required maxlength="120"'),'Room name help')}
    ${explain('robot','Name on Dreame map (optional)',input('robotName',room.robotName,'text','maxlength="120"'),'Robot name help')}
    ${explain('map','Room on the Dreame map',`<select id="segment-pick">${segmentOptions(room.segmentProblem ? '' : room.segment)}</select>`,'Map room help')}
    <input type="hidden" name="segmentMap" value="${escape(model.map.key)}">
    <input type="hidden" name="selectMap" value="">
    <p class="muted full" id="segment-source" aria-live="polite">${segmentMessage()}</p>
    ${explain('segment','Map segment ID',input('segment',room.segment,'number','min="1" max="255"'),'Segment ID help')}
    ${explain('door','Door contact',input('door',room.door,'text','list="door-options"'),'Door contact help')}
    <datalist id="door-options">${entityOptions('binary_sensor')}</datalist>
    <div class="room-field full">
      <span class="muted" id="sensor-heading">${t('Motion or presence sensors')}</span>
      <input type="hidden" name="sensors" value="${escape(room.sensors)}">
      <ul class="sensor-list" id="sensor-list" aria-labelledby="sensor-heading" aria-describedby="sensor-help" aria-live="polite">${sensorRows(room.sensors)}</ul>
      <small id="sensor-help">${t('Presence sensors help')}</small>
      <div class="sensor-picker">
        <label><span>${t('Find a presence entity')}</span><input id="sensor-pick" list="presence-options" autocomplete="off" aria-describedby="room-help-picker"></label>
        ${action('Add sensor','id="sensor-add"','plus')}
        <datalist id="presence-options">${entityOptions('binary_sensor')}${entityOptions('switch')}</datalist>
      </div>
      <small id="room-help-picker">${t('Add sensor help')}</small>
    </div>
    <div class="room-field">${checkbox('ignoreShortPresence',room.ignoreShortPresence,'Allow cleaning during short presence').replace('<input ','<input aria-describedby="room-help-short-presence" ')}
    <small id="room-help-short-presence">${t('Short presence help')}</small></div>
    ${explain('threshold','Minimum presence signal (sec)',input('shortPresenceSeconds',room.shortPresenceSeconds ?? model.roomDefaults.shortPresenceSeconds,'number','required min="1" max="3600"'),'Presence threshold help')}
    ${explain('mode','Cleaning mode',select('mode',roomModes,room.mode),'Room mode help')}
    ${explain('passes','Cleaning passes',level('passes',[[1,'1'],[2,'2'],[3,'3']]),'Cleaning passes help')}
    ${explain('suction','Room suction',level('suction',[[0,'Quiet'],[1,'Standard'],[2,'Strong'],[3,'Turbo']]),'Room suction help')}
    ${explain('water','Mop water level',level('water',[[1,'Low'],[2,'Medium'],[3,'High']]),'Mop water help')}
    ${explain('priority','Priority',number('priority',0,100),'Room priority help')}
    ${explain('activity','Occupied time before cleaning (min)',number('activity',0,1440),'Room activity help')}
    ${explain('vacancy','Vacancy before cleaning (min)',number('vacant',0,1440),'Room vacancy help')}
    ${explain('interval','Minimum interval (h)',number('interval',1,720),'Room interval help')}
    <div class="room-field full">${checkbox('enabled',room.enabled,'Automatic cleaning').replace('<input ','<input aria-describedby="room-help-auto" ')}
    <small id="room-help-auto">${t('Room automation help')}</small></div>
    </div><div class="actions"><button class="primary">${icon('check')}${t('Save')}</button>${action('Cancel','id="close-edit"')}</div></form>`
}
function roomList(id,pick) {
  return pagedList(id,model.rooms,itemName,items=>
    `<div class="rooms">${items.map(({item})=>roomCard(item,pick)).join('')}</div>`)
}

function rooms() {
  return `${edit ? roomEditor() : `<div class="toolbar">${action('Add room','id="add-room" class="primary"','plus')}</div>`}
    ${roomList('rooms',false)}`
}

function queuedRoom(job,index) {
  const id=escape(job.id)
  const choices=modes.filter(mode => mode===job.mode || model.availableModes.includes(mode))
  const move = (direction,label,arrow,disabled) => `<button type="button" class="queue-move"
    data-queue-move="${id}" data-direction="${direction}" aria-label="${t(label)} · ${escape(job.name)}"
    title="${t(label)}" ${disabled?'disabled':''}><span aria-hidden="true">${arrow}</span></button>`
  return `<li class="queue-item">
    <strong>${escape(job.name)}</strong>
    <div class="actions">
      <select aria-label="${t('Cleaning mode')} · ${escape(job.name)}" data-queue-mode="${id}">${options(choices,job.mode)}</select>
      ${move(-1,'Move up','↑',index===0)}
      ${move(1,'Move down','↓',index===model.queue.length-1)}
      ${action('Remove','data-cancel="'+id+'"')}
    </div>
  </li>`
}
function queue() {
  const job = model.active
  const candidates = model.rooms.filter(room => room.rule.score !== undefined && job?.roomId !== room.id && !job?.members?.some(member=>member.roomId===room.id))
    .sort((a,b) => b.rule.score-a.rule.score)
  return `<section class="panel"><h2>${t('Cleaning now')}</h2>
    ${job ? `<h3>${escape(job.name)} · ${t(job.mode)}${job.profile?' · '+escape(job.profile):''}</h3>
    ${job.startedAt?jobProgress(job):`<p>${t(job.accepted?'Command accepted — waiting for the robot to start':'Waiting for robot confirmation')}</p>`}
    ${job.dispatchError?`<p class="warn">${escape(job.dispatchError)}</p>`:''}
    ${action('Return to dock','data-stop="'+job.id+'"'+(job.stopRequested?' disabled':''),'robot')}` : t('No active task')}</section>
    <section class="panel"><h2>${t('Pending')}</h2>
    ${model.queue.length ? pagedList('queue',model.queue,itemName,items=>
      `<ol class="pending-queue">${items.map(({item,index})=>queuedRoom(item,index)).join('')}</ol>`) : t('No queued rooms')}</section>
    ${candidates.length ? `<section class="panel"><h2>${t('Eligible for automatic cleaning')}</h2>
       ${pagedList('automatic-queue',candidates,itemName,(items,start)=>
        `<ol start="${start+1}">${items.map(({item:room})=>`<li>${escape(room.name)} · ${t(room.mode)} · ${t('Priority')} ${room.priority}</li>`).join('')}</ol>`)}</section>` : ''}`
}
const listPageSize = 20
const listStates = new Map()
const listRenderers = new Map()

function searchText(value) {
  return String(value ?? '').toLocaleLowerCase(language)
    .normalize('NFD').replace(/\p{M}/gu,'').replaceAll('ł','l')
}

function pagedList(id, entries, names, renderItems, empty='No records yet') {
  if (!listStates.has(id)) listStates.set(id,{query:'',page:0})
  const state = listStates.get(id)
  const renderResults = () => {
    const query = searchText(state.query.trim())
    const matches = entries.map((item,index)=>({item,index}))
      .filter(({item})=>!query || names(item).some(value=>searchText(value).includes(query)))
    const pages = Math.ceil(matches.length/listPageSize)
    state.page = Math.max(0,Math.min(state.page,pages-1))
    const start = state.page*listPageSize
    const visible = matches.slice(start,start+listPageSize)
    const number = new Intl.NumberFormat(language)
    const navigation = pages>1 ? `<div class="actions pagination">
      ${action('Previous page',`data-list-page="${id}" data-step="-1" ${state.page===0?'disabled':''}`)}
      <span class="muted">${number.format(start+1)}–${number.format(start+visible.length)} / ${number.format(matches.length)}</span>
      ${action('Next page',`data-list-page="${id}" data-step="1" ${state.page===pages-1?'disabled':''}`)}
    </div>` : ''
    return (visible.length ? renderItems(visible,start) :
      `<p class="muted">${t(query?'No matching entries':empty)}</p>`)+navigation
  }
  listRenderers.set(id,renderResults)
  return `<div class="toolbar"><input type="search" data-list-search="${id}" value="${escape(state.query)}"
    placeholder="${t('Search by name')}" aria-label="${t('Search by name')}" aria-controls="list-${id}"></div>
    <div id="list-${id}">${renderResults()}</div>`
}

const itemName = item => [item.name]
function pagedTable(id,headers,entries,names,row) {
  return pagedList(id,entries,names,items=>table(headers,items.map(({item})=>row(item))))
}

function table(headers,rows) {
  if (!rows.length) return `<p class="muted">${t('No records yet')}</p>`
  const labels = headers.map(t)
  return `<div class="table"><table role="table"><thead role="rowgroup"><tr role="row">${labels.map(label =>
    `<th scope="col" role="columnheader">${label}</th>`).join('')}</tr></thead>
  <tbody role="rowgroup">${rows.map(row => `<tr role="row">${row.map((value,index) =>
    `<td role="cell"><span class="table-label" aria-hidden="true">${labels[index]}</span><div class="table-value">${value}</div></td>`
  ).join('')}</tr>`).join('')}</tbody></table></div>`
}
function planning(filter) {
  if (!model.planning) return `<p class="muted" role="status">${t('Loading planning data…')}</p>`
  const number = new Intl.NumberFormat(language)
  const rows = model.planning.filter(item => !roomFilter || item.roomId===roomFilter)
  const unit = (key,value) => new Intl.NumberFormat(language,{
    style:'unit',unit:key==='interval'?'hour':'minute',unitDisplay:'short',
  }).format(value)
  const details = item => item.suggestions.length ? item.suggestions.map(suggestion => {
    const {key,current,proposed,delayed,kept,measured}=suggestion
    const label=key==='interval'?'Minimum interval (h)':'Required room use'
    const change=unit(key,current)+' → '+unit(key,proposed)
    const evidence = [
      `${t('Unnecessary runs delayed')} ${number.format(delayed)}`,
      `${t('Needed runs still eligible')} ${number.format(kept)}`,
      `${t('Measured ratings')} ${number.format(measured)}`,
    ].join(' · ')
    return `<div class="history-confirmation">
      <strong>${t(label)} · ${escape(change)}</strong><small>${evidence}</small>
      <div class="actions">${action('Apply suggestion',
        `data-apply-suggestion="${escape(item.roomId)}" data-parameter="${key}" data-current="${current}" data-proposed="${proposed}"`,'check')}</div>
    </div>`
  }).join('') : t('No supported adjustment yet')
  return `<p class="muted">${t('Planning uses ratings from the last 90 days. Suggestions use automatic runs in the current cleaning mode and change one setting at a time.')}</p>`+
    `<p class="muted">${t('A suggestion must delay at least two rated unnecessary runs while keeping all measured needed runs eligible. Rate more cleanings in History to build a comparison.')}</p>`+
    filter + pagedTable('planning',['Room','Needed','Too frequent / unnecessary','Rated automatic runs','Suggested change'],
      rows,item=>[item.name],item=>[escape(item.name),number.format(item.counts.needed),
        number.format(item.counts.tooFrequent),number.format(item.automatic),details(item)])
}

function history() {
  const tabs = `<div class="subnav">${['History','Statistics','Planning','Logs','Robot faults'].map(view => action(view,`data-sub="${view}"${sub===view?' aria-current="page"':''}`)).join('')}</div>`
  const rooms = [...new Map([...model.rooms.map(room => [room.id,room.name]),...model.stats.map(item => [item.roomId,item.name])])]
  const filter = `<div class="toolbar"><select id="room-filter" aria-label="${t('Room')}">${option('',t('All rooms'),roomFilter)}${rooms.map(([id,name]) => option(id,escape(name),roomFilter)).join('')}</select>
  ${sub==='History'?`<select id="result-filter" aria-label="${t('Result')}">${option('',t('All results'),resultFilter)}${options(results,resultFilter)}</select>`:''}</div>`
  let content
  if (sub==='Robot faults') {
    const number=new Intl.NumberFormat(language,{maximumFractionDigits:1})
    const interval = ms => {
      const [unit,divisor] = ms>=86400000 ? ['day',86400000] : ms>=3600000 ? ['hour',3600000] : ['minute',60000]
      return new Intl.NumberFormat(language,{style:'unit',unit,maximumFractionDigits:1}).format(ms/divisor)
    }
    content = pagedTable('faults',['Robot faults','Occurrences','Mean time between faults','Mean cleanings between faults','Last seen'],
      model.faults,item=>[item.label,translate(item.label,language)],item=>[t(item.label),item.count,item.averageTime===null?'—':interval(item.averageTime),
        item.averageJobs===null?'—':number.format(item.averageJobs),date(item.latest)])+
      pagedTable('fault-history',['Time','Robot faults','Code','Reason'],model.faultHistory,
        item=>[item.label,translate(item.label,language),item.detail],item=>[date(item.at),t(item.label),escape(item.code ?? '—'),escape(item.detail)])
  } else if (sub==='Logs') {
    content = `<div class="toolbar"><select id="log-filter" aria-label="${t('Logs')}">${option('',t('All levels'),logFilter)}${option('warn',t('Warnings'),logFilter)}</select></div>`+
      pagedTable('logs',['Time','Result','Reason'],model.logs.filter(item => !logFilter || item.level===logFilter),
        item=>[item.message,translate(item.message,language),item.detail],item => [date(item.at),`<span class="${item.level==='warn'?'warn':''}">${t(item.message)}</span>`,escape(item.detail)])
  } else if (sub==='Planning') {
    content = planning(filter)
  } else if (sub==='Statistics') {
    content = `<p class="muted">${t('Preparing to leave the dock for cleaning can take up to 2.5 minutes. This time is included in route estimates.')}</p>` +
      filter + pagedTable('statistics',['Room','Cleaning mode',...results,'Average','Measured runs'],
      model.stats.filter(item => !roomFilter || item.roomId===roomFilter),itemName,item => [escape(item.name),t(item.mode),...results.map(result => item[result]),duration(item.average),item.samples])
  } else {
    content = filter + pagedTable('history',['Time','Room','Cleaning mode','Result','Duration','Reason','Rate cleaning need'],model.history
      .filter(item => (!roomFilter || item.roomId===roomFilter) && (!resultFilter || item.outcome===resultFilter)),
      itemName,item => [date(item.finishedAt),escape(item.name),t(item.mode)+(item.profile ? `<br><small>${escape(item.profile)}</small>` : ''),t(item.outcome),duration(item.duration),t(item.reason)+' · '+t(item.source)+(item.priorAverage ? `<br><small>${t('Previous average')} · ${duration(item.priorAverage)}</small>` : '')+confirmCleaningActions(item)+(item.retryRobotSuction ? `<div class="actions">${action('Retry with robot suction','data-retry-suction="'+escape(item.id)+'"')}</div>` : ''),cleaningRatingActions(item)])
  }
  return tabs+`<section class="panel">${content}</section>`
}

function settings() {
  const s = model.settings
  const modeOptions = model.entities.find(item => item.id === s.modeEntity)?.options || []
  return `<form class="panel" id="settings-form"><div class="fields">
    ${field('Vacuum entity',input('vacuum',s.vacuum,'text','list="vacuum-entities"'))}
    ${field('Operational error sensor (optional)',input('operationalErrorEntity',s.operationalErrorEntity ?? '','text','list="operational-error-entities"'))}
    <datalist id="operational-error-entities">${entityOptions('sensor')}</datalist>
    ${field('Cleaning mode entity',input('modeEntity',s.modeEntity,'text','list="select-entities"'))}
    <datalist id="vacuum-entities">${entityOptions('vacuum')}</datalist>
    <datalist id="select-entities">${entityOptions('select')}</datalist>
    <datalist id="mode-options">${modeOptions.map(item => option(item,escape(item))).join('')}</datalist>
    ${field('Vacuum option',input('vacuumOption',s.vacuumOption,'text','list="mode-options"'))}
    ${field('Mop option',input('mopOption',s.mopOption,'text','list="mode-options"'))}
    ${field('Combined option',input('bothOption',s.bothOption,'text','list="mode-options"'))}
    ${field('Sequential option',input('vacuumThenMopOption',s.vacuumThenMopOption,'text','list="mode-options"'))}
    ${field('Start time',input('start',s.start,'time','required'))}
    ${field('End time',input('end',s.end,'time','required'))}
    ${field('Dock cooldown (min)',input('cooldown',s.cooldown,'number','required min="0" max="60"'))}
    ${field('Monitoring timeout (min)',input('timeout',s.timeout,'number','required min="5" max="240"'))}
    ${checkbox('enabled',s.enabled,'Automatic cleaning')}
    </div><h2>${icon('clock')} ${t('Quiet hours')}</h2>
    <p class="muted">${t('Applies to new vacuuming tasks started within these hours.')}</p>
    <div class="fields">
    ${checkbox('quietEnabled',s.quietEnabled,'Use lower suction during quiet hours')}
    ${field('Suction select for Home Assistant areas',input('suctionEntity',s.suctionEntity,'text','list="select-entities"'))}
    ${checkbox('widgetsAdminOnly',s.widgetsAdminOnly,'Administrator-only dashboard cards')}
    ${checkbox('resumeAfterError',s.resumeAfterError,'Try resuming paused cleaning once after a robot error')}
    ${checkbox('allowRobotSuction',s.allowRobotSuction,'Allow robot suction when a level cannot be set')}
    ${field('Quiet hours start',input('quietStart',s.quietStart,'time','required'))}
    ${field('Quiet hours end',input('quietEnd',s.quietEnd,'time','required'))}
    ${field('Suction during quiet hours',`<select name="quietSuction">${option('0',t('Quiet'),String(s.quietSuction))}
    ${option('1',t('Standard'),String(s.quietSuction))}</select>`)}
    </div><div class="actions"><button class="primary">${icon('check')}${t('Save')}</button>
    ${action('Suggest Dreame modes','id="suggest-modes"','robot')}</div></form>
    <section class="panel"><div class="fields">${field('Language',`<select id="language">${option('auto',t('Match Home Assistant'),preference)}${option('en','English',preference)}${option('pl','Polski',preference)}${option('de','Deutsch',preference)}${option('es','Español',preference)}${option('fr','Français',preference)}${option('it','Italiano',preference)}${option('pt','Português',preference)}</select>`)}</div></section>
    <section class="panel"><h2>${t('Room cards')}</h2>
      <label class="actions"><input id="room-progress-details" type="checkbox" ${showRoomProgressDetails?'checked':''}>
      <span>${t('Show elapsed and target minutes on room cards')}</span></label>
    </section>
    <section class="panel"><h2>${t('Configuration backup')}</h2>
    <p>${t('Restore replaces rooms and settings and pauses automation. History is kept.')}</p>
    <div class="actions"><a class="button" href="api/backup" download>${t('Download backup')}</a></div>
    <form id="restore-form" class="toolbar"><input type="file" name="backup" aria-label="${t('Configuration backup')}" accept=".json,application/json" required>
    <button>${t('Restore backup')}</button></form></section>
    <section class="panel"><h2>${t('About Smart Cleaning')} <span class="tag">v${escape(model.version)}</span></h2>
    <p>${t('Schedules Dreame room cleaning from presence and tracks the results.')}</p>
    <a class="button coffee" href="https://buymeacoffee.com/buuuudzik" target="_blank" rel="noopener noreferrer">${icon('coffee')} Buy me a coffee</a></section>`
}

function widgets() {
  const resource='/local/smart-cleaning/dashboard-card.js'
  const room=model.rooms.find(room=>room.id===widgetRoom) ?? model.rooms[0]
  const yamlSystem='type: custom:smart-cleaning-card'
  const yamlRoom='type: custom:smart-cleaning-room-card\nroom_id: '+JSON.stringify(room?.id ?? 'your-room-id')
  const config=(id,code)=>`<textarea readonly rows="3" id="${id}" aria-label="${t('Card configuration')}">${escape(code)}</textarea>
    ${action('Copy YAML',`data-copy="${id}"`)}`
  return `<section class="panel">
    <h2>${t('Install the dashboard resource')}</h2>
    <p>${t('Add the module below in Home Assistant under Settings → Dashboards → Resources. Then add a Manual card and paste its YAML.')}</p>
    <div class="actions"><input id="widget-resource" readonly size="48" aria-label="${t('Dashboard resource URL')}" value="${escape(resource)}">
    ${action('Copy resource URL','data-copy="widget-resource"')}${action('Reinstall card file','id="install-cards"')}</div>
    </section>
    <p>${t('For standard accounts, add the following entry to Home Assistant configuration.yaml and restart Home Assistant Core.')}</p>
    <div class="actions"><input id="widget-integration" readonly value="smart_cleaning:" aria-label="${t('Card configuration')}"> ${action('Copy YAML','data-copy="widget-integration"')}</div>
    <p class="muted">${t('The demos use sample data. Their controls do not send commands to your robot.')}</p>
    <div class="widget-grid"><section class="panel"><h2>${t('System card')}</h2>
    ${config('widget-system-yaml',yamlSystem)}<smart-cleaning-card id="widget-demo-system"></smart-cleaning-card></section>
    <section class="panel"><h2>${t('Room card')}</h2>
    ${model.rooms.length?field('Room',`<select id="widget-room">${model.rooms.map(item=>option(item.id,escape(item.name),room?.id)).join('')}</select>`):`<p>${t('Add a room to copy a ready-to-use room card.')}</p>`}
    ${config('widget-room-yaml',yamlRoom)}<smart-cleaning-room-card id="widget-demo-room"></smart-cleaning-room-card></section></div>`
}
async function copyWidget(id) {
  const source=node(id)
  try {
    if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable')
    await navigator.clipboard.writeText(source.value)
  } catch {
    source.focus()
    source.select()
    if (!document.execCommand('copy')) return notify('Copy the selected text manually')
  }
  notify('Copied')
}

function guide() {
  return [
    ['Connect Dreame','In Settings, select the vacuum and its cleaning mode select entity. Map each mode to the exact option exposed by Home Assistant.'],
    ['Add rooms and rules','Use the Dreame map segment ID for each room. Choose presence sensors, a minimum occupied and vacant time, and the room priority.'],
    ['Run and review','Queue multiple rooms from Overview. Smart Cleaning sends one room at a time. History shows outcomes, and averages use completed runs with a measured duration.'],
  ].map(([title,details]) => `<section class="panel"><h2>${t(title)}</h2><p>${t(details)}</p></section>`).join('')
}

function floor() {
  if (!model.floorPlan) return ''
  const {visits,finish} = model.route
  const route = pagedList('floor-route',visits,itemName,(items,start)=>`<ol start="${start+1}">
    ${items.map(({item:visit})=>`<li><strong>${escape(visit.name)}</strong> · ${visit.active?t('Cleaning now')+' · ':''}${t(visit.mode)} ·
      ${visit.estimated ? duration(visit.estimated) : t('No duration estimate')}
      ${visit.finish ? ' · '+t('Estimated finish')+' '+date(visit.finish) : ''}
      ${visit.provisional ? ' · '+t('Automatic candidate') : ''}</li>`).join('')}</ol>`,'No queued rooms')
  return `<section class="panel" id="floor-plan" tabindex="0">
    <div class="toolbar">
      ${field('Room',`<select id="plan-room"></select>`)}
      ${field('Background photo',`<input id="plan-photo" type="file" accept="image/*">`)}
      ${action('Remove background','id="plan-no-photo"')}
    </div>
    <p class="muted">${t('Choose a room and mark its corners. You can also paste a background photo here.')}</p>
    <canvas id="plan-canvas" width="1000" height="620" aria-label="${t('Floor plan')}"></canvas>
    <div class="actions plan-actions">
      ${action('Undo corner','id="plan-undo"')}
      ${action('Close outline','id="plan-outline"')}
      ${action('Remove outline','id="plan-remove"')}
      ${action('Save floor plan','id="plan-save" class="primary"','check')}
    </div></section>
    <section class="panel"><h2>${t('Cleaning order and estimates')}</h2>${route}
      ${visits.length ? `<p><strong>${t('Estimated finish')}</strong> · ${finish?date(finish):t('No finish estimate')}</p>` : ''}</section>`
}

function fitFloorPlan() {
  const canvas=node('plan-canvas')
  if (!canvas) return
  const top=canvas.getBoundingClientRect().top+window.scrollY
  const available=window.innerHeight-top-72
  canvas.style.setProperty('--plan-fit-height',Math.max(120,available)+'px')
}
window.addEventListener('resize',fitFloorPlan)

function render() {
  header()
  if (!model) return
  listRenderers.clear()
  const screens = {overview,rooms,floor,queue,history,widgets,settings,guide}
  node('view').innerHTML = `<h1>${t(tabs.find(([key]) => key===current)[1])}</h1>`+screens[current]()
  if (current==='widgets') {
    const labels={kitchen:translate('Demo kitchen',language),living:translate('Demo living room',language)}
    node('widget-demo-system').setConfig({demo:true,language,labels})
    node('widget-demo-room').setConfig({demo:true,language,labels,room_id:'demo-living'})
  }
  if (current==='floor') {
    fitFloorPlan()
    mountPlan({model,node,t,escape,option,send,notify})
  }
}

async function refresh(force=false) {
  if (refreshRunning) return
  refreshRunning = true
  const previous = model
  try {
    const flags = current==='floor' ? '?plan=1' : current==='history' && sub==='Planning' ? '?planning=1' : ''
    const response = await fetch('api/status'+flags)
    if (!response.ok) throw new Error('Offline')
    model = await response.json()
    online = model.connected
  } catch {online = false}
  finally {refreshRunning = false}
  const nextLanguage = languageFor()
  const changed = language !== nextLanguage
  language = nextLanguage
  const editing = node('view').querySelector('.cleaning-rating-menu[open]') || node('scene-editor')?.open || node('queue-order')?.open || current==='widgets' || edit || node('floor-plan')?.dataset.loading || schedulePending.size || node('settings-form')?.dataset.dirty || node('restore-form')?.elements.backup.files.length || node('view').contains(document.activeElement)
  const roomForm=node('room-form')
  if (roomForm && model?.map && JSON.stringify(previous?.map) !== JSON.stringify(model.map)) {
    const {segment,segmentMap,selectMap}=roomForm.elements
    if (!selectMap.value) segmentMap.value=model.map.key
    node('segment-pick').innerHTML=segmentOptions(segmentMap.value===model.map.key ? segment.value : '')
    node('segment-source').innerHTML=segmentMessage()
  }
  if (force || !previous || (!editing && (changed || JSON.stringify(previous) !== JSON.stringify(model) || (current==='queue' && model?.active)))) render()
  else {
    if (node('connection').dataset.online !== String(online)) header()
    const ratingMenus = node('view').querySelectorAll('[data-rating-for]')
    if (ratingMenus.length) {
      const rateable = new Set(model.history.filter(job => job.canRate).map(job => job.id))
      for (const menu of ratingMenus) {
        if (!rateable.has(menu.dataset.ratingFor)) {
          if (menu.previousElementSibling?.classList.contains('saved-cleaning-rating')) menu.remove()
          else menu.replaceWith(document.createTextNode('—'))
        }
      }
    }
    for (const field of node('view').querySelectorAll('[data-last-cleaning]')) {
      const elapsed=timeSince(Number(field.dataset.lastCleaning))
      if (field.textContent!==elapsed) field.textContent=elapsed
    }
  }
}

async function send(action,value,onSuccess=()=>{},onError=notify) {
  if (sending) return
  sending = true
  try {
    const response = await fetch('api/action',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,value})})
    const result = await response.json()
    if (!response.ok) throw new Error(result.error)
    onSuccess()
    notify('Saved')
    await refresh(true)
    render()
  } catch (error) {onError(error.message)}
  finally {sending = false}
}

document.addEventListener('click',event => {
  const button = event.target.closest('button[type="button"],#nav button')
  if (!button) return
  const {tab,sub:subtab,edit:id,remove,cancel,stop} = button.dataset
  if (tab) {if (tab!=='overview') showSceneDetails=false;current=tab;edit=null;render();if (tab==='floor') void refresh(true)}
  else if (subtab) {sub=subtab;render();if (sub==='Planning') void refresh(true)}
  else if (button.dataset.listPage) {
    const id = button.dataset.listPage
    listStates.get(id).page += Number(button.dataset.step)
    const results = node('list-'+id)
    results.innerHTML = listRenderers.get(id)()
    const next = results.querySelector(`[data-step="${button.dataset.step}"]:enabled`) ??
      results.querySelector('button[data-step]:enabled')
    next?.focus()
  }
  else if (button.id==='add-room') {
    edit={...model.roomDefaults}
    render()
  }
  else if (button.id==='close-edit') {edit=null;render()}
  else if (id) {current='rooms';edit=model.rooms.find(room => room.id===id);render()}
  else if (remove && confirm(translate('Delete this room?',language))) void send('remove',{id:remove},()=>chosen.delete(remove))
  else if (cancel) void send('cancel',{id:cancel})
  else if (button.dataset.queueMove) void send('queue-edit',{id:button.dataset.queueMove,direction:Number(button.dataset.direction)})
  else if (button.dataset.robotControl) void send('robot-control',{service:button.dataset.robotControl})
  else if (stop && confirm(translate('Send the robot back to the dock?',language))) void send('stop',{id:stop})
  else if (button.dataset.meter) {
    const key=button.dataset.meter
    const expanded=button.getAttribute('aria-expanded')!=='true'
    expandedRoomMeters.set(key,expanded)
    button.setAttribute('aria-expanded',String(expanded))
    node('progress-'+key).hidden=!expanded
  }
  else if (button.dataset.cleanRoom) {
    void send('queue',{ids:[button.dataset.cleanRoom],mode:button.dataset.cleanMode})
  }
  else if (button.dataset.rateCleaning) {
    void send('rate-cleaning',{id:button.dataset.rateCleaning,rating:button.dataset.rating || null})
  }
  else if (button.dataset.applySuggestion) {
    const {applySuggestion:id,parameter:key,current,proposed}=button.dataset
    if (confirm(translate('Apply this change to the room automation settings?',language))) {
      void send('apply-cleaning-suggestion',{id,key,current:Number(current),proposed:Number(proposed)})
    }
  }
  else if (button.dataset.confirmCleaning) {
    const mode=button.dataset.confirmMode
    if (confirm(translate('Confirm this cleaning result?',language)+' '+translate(mode,language))) {
      void send('confirm-cleaning',{id:button.dataset.confirmCleaning,mode})
    }
  }
  else if (button.dataset.retrySuction && confirm(translate('Retry using the level set on the robot? The robot may be louder.',language))) {
    void send('queue-retry-default',{id:button.dataset.retrySuction})
  }
  else if (button.dataset.pauseRoom) {
    const duration=button.closest('.room-pause').querySelector('select').value
    void send('room-pause',{id:button.dataset.pauseRoom,minutes:duration==='forever'?null:Number(duration)})
  }
  else if (button.dataset.resumeRoom) void send('room-pause',{id:button.dataset.resumeRoom,minutes:0})
  else if (button.dataset.copy) void copyWidget(button.dataset.copy)
  else if (button.id==='install-cards') void send('install-cards',{})
  else if (button.dataset.removeSensor) changeSensors(button.dataset.removeSensor,true)
  else if (button.id==='sensor-add') changeSensors(node('sensor-pick').value.trim())
  else if (button.id==='suggest-modes') suggestModes()
  else if (button.id==='scene-details') {
    showSceneDetails=!showSceneDetails
    render()
    node('scene-details')?.focus()
  }
  else if (button.id==='scene-new') openScene()
  else if (button.dataset.sceneEdit) openScene(model.scenes.find(scene=>scene.id===button.dataset.sceneEdit))
  else if (button.dataset.sceneRun) void send('scene-run',{id:button.dataset.sceneRun})
  else if (button.id==='scene-cancel') node('scene-editor').close()
  else if (button.dataset.sceneRemove && confirm(translate('Delete this scene?',language))) {
    void send('scene-remove',{id:button.dataset.sceneRemove},()=>node('scene-editor')?.close(),sceneError)
  } else if (button.dataset.sceneMove) {
    const row=button.closest('li')
    if (button.dataset.sceneMove==='-1') row.previousElementSibling?.before(row)
    else row.nextElementSibling?.after(row)
    button.focus()
  }
  else if (button.dataset.draftRoom) moveQueueDraft(button.dataset.draftRoom,Number(button.dataset.draftDirection))
  else if (button.id==='queue-order-cancel') node('queue-order').close()
  else if (button.id==='queue-order-confirm') {
    node('queue-order').close()
    void send('queue',{ids:queueDraft,mode,preserveOrder:true,groupRooms:node('queue-group-rooms').checked},()=>chosen.clear())
  }
  else if (button.id==='enqueue') {
    if (!model.settings.modeEntity || !model.availableModes.includes(mode)) return notify('Configure the selected cleaning mode in Settings')
    const rooms=selectedRooms()
    if (rooms.length>1) openQueueOrder(rooms)
    else if (rooms.length===1) void send('queue',{ids:[rooms[0].id],mode},()=>chosen.clear())
  }
})

document.addEventListener('change',({target}) => {
  if (target.dataset.schedule) {void changeSchedule(target);return}
  if (target.dataset.queueMode) {
    const job=model.queue.find(job=>job.id===target.dataset.queueMode)
    const value=target.value
    if (job) {
      target.value=job.mode
      if (job.mode!==value) void send('queue-edit',{id:job.id,mode:value})
    }
    return
  }
  const room = target.dataset.room
  if (room) {
    if (target.checked) chosen.add(room)
    else chosen.delete(room)
    const count=selectedRooms().length
    node('queue-count').textContent=count
    node('enqueue').disabled=count===0
  } else if (target.id==='widget-room') {
    widgetRoom=target.value
    const code=node('widget-room-yaml')
    code.value='type: custom:smart-cleaning-room-card\nroom_id: '+JSON.stringify(widgetRoom)
  } else if (target.id==='segment-pick' && target.value) {
    const form=node('room-form')
    form.elements.segment.value=target.value
    form.elements.selectMap.value='yes'
    form.elements.segmentMap.value=model.map.key
    form.elements.robotName.value=model.segments.find(item => item.id===Number(target.value))?.name ?? ''
  } else if (target.id==='room-progress-details') {
    showRoomProgressDetails=target.checked
    expandedRoomMeters.clear()
    localStorage.setItem(progressDetailsKey,showRoomProgressDetails?'1':'0')
  } else if (target.id==='language') {
    if (node('settings-form').dataset.dirty && !confirm(translate('Discard unsaved settings?',language))) {target.value=preference;return}
    preference=target.value
    localStorage.setItem('smart-cleaning-language',preference)
    language=languageFor()
    render()
  } else if (target.id==='room-filter') {
    roomFilter=target.value
    for (const id of ['history','statistics','planning']) if (listStates.has(id)) listStates.get(id).page=0
    render()
  } else if (target.id==='result-filter') {resultFilter=target.value;listStates.get('history').page=0;render()}
  else if (target.id==='log-filter') {logFilter=target.value;listStates.get('logs').page=0;render()}
  else if (target.name==='mode' && current==='overview' && !target.closest('#scene-form')) mode=target.value
})

document.addEventListener('keydown',event => {
  if (event.target.id !== 'sensor-pick' || event.key !== 'Enter' || event.isComposing) return
  event.preventDefault()
  changeSensors(event.target.value.trim())
})

function suggestModes() {
  const form=node('settings-form')
  const {vacuum,modeEntity}=form.elements
  const id=vacuum.value.split('.')[1]
  const exact=model.entities.find(item => item.id===`select.${id}_cleaning_mode`)
  const selected=model.entities.find(item => item.id===modeEntity.value)
  const entity=selected || exact
  if (!entity?.options?.length) return notify('Choose the Dreame cleaning mode entity first')
  modeEntity.value=entity.id
  modeEntity.dispatchEvent(new Event('input',{bubbles:true}))
  const accepted={vacuum:['sweeping','vacuum','vacuuming','quiet'],mop:['mopping','mop'],both:['sweeping_and_mopping','vacuum_and_mop','vacuuming_and_mopping','auto'],vacuumThenMop:['mopping_after_sweeping','mop_after_vacuum','vacuum_then_mop','sweeping_then_mopping','deep_clean']}
  for (const [mode,aliases] of Object.entries(accepted)) {
    const field=form.elements[mode+'Option']
    if (field.value && entity.options.includes(field.value)) continue
    field.value=entity.options.find(option => aliases.includes(option.toLowerCase().replace(/\s+/g,'_'))) ?? ''
  }
  notify('Review the suggested modes and save')
}

document.addEventListener('input',({target}) => {
  const list = target.dataset.listSearch
  if (list) {
    Object.assign(listStates.get(list),{query:target.value,page:0})
    node('list-'+list).innerHTML = listRenderers.get(list)()
    return
  }
  if (target.form?.id === 'room-form' && target.name==='segment') target.form.elements.selectMap.value=''
  if (target.form?.id !== 'settings-form') return
  target.form.dataset.dirty='true'
  if (target.name==='modeEntity') {
    const options = model.entities.find(item => item.id===target.value)?.options || []
    node('mode-options').innerHTML=options.map(item => option(item,escape(item))).join('')
  }
})

document.addEventListener('submit',async event => {
  const form=event.target
  if (form.id === 'restore-form') {
    event.preventDefault()
    const file = form.elements.backup.files[0]
    if (!file || file.size > 1_000_000) return notify('Unsupported Smart Cleaning backup')
    if (!confirm(translate('Restore replaces rooms and settings and pauses automation. History is kept.',language))) return
    try {await send('restore',JSON.parse(await file.text()),()=>{chosen.clear();resetPlan()})}
    catch {notify('Unsupported Smart Cleaning backup')}
    return
  }
  if (form.id==='scene-form') {
    event.preventDefault()
    const fields=new FormData(form)
    const ids=fields.getAll('rooms')
    if (!ids.length) return sceneError('Choose a scene name, mode and at least one room')
    void send('scene-save',{id:form.dataset.id,name:fields.get('name'),mode:fields.get('mode'),ids,groupRooms:fields.has('groupRooms')},
      ()=>node('scene-editor')?.close(),sceneError)
    return
  }
  if (!['settings-form','room-form'].includes(form.id)) return
  event.preventDefault()
  const value=Object.fromEntries(new FormData(form))
  value.enabled=form.elements.enabled.checked
  if (form.id==='room-form') void send('room',{...value,ignoreShortPresence:form.elements.ignoreShortPresence.checked,selectMap:value.selectMap==='yes',id:edit.id},()=>{edit=null})
  else void send('settings',{...value,quietEnabled:form.elements.quietEnabled.checked,resumeAfterError:form.elements.resumeAfterError.checked,allowRobotSuction:form.elements.allowRobotSuction.checked,widgetsAdminOnly:form.elements.widgetsAdminOnly.checked})
})

header()
void refresh(true)
setInterval(()=>void refresh(),4000)

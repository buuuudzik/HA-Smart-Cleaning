const types = {system:'smart-cleaning-card',room:'smart-cleaning-room-card'}
export const roomIcons = {
  room:['General room','M4 3h16v18H4zM4 12h8m0-9v5m0 8v5'],
  living:['Living room','M5 12V8a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v4M3 16v-3a2 2 0 0 1 4 0v1h10v-1a2 2 0 0 1 4 0v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zm2 2v2m14-2v2'],
  kitchen:['Kitchen','M5 3h14v18H5zM5 9h14m-11 5v3m8-11h.01m-4 0h.01m-4 0h.01'],
  bedroom:['Bedroom','M3 18V7m18 11v-4H3m0-3h5v3m1-3h10a2 2 0 0 1 2 2v1M3 18h18'],
  bathroom:['Bathroom','M3 12h18l-2 6H5zm2 0V6a3 3 0 0 1 6 0v1m-5 11v2m12-2v2'],
  office:['Office','M4 5h16v11H4zM9 20h6m-3-4v4'],
  dining:['Dining room','M5 3v6a2 2 0 0 0 4 0V3M7 3v18m9-18c-2 2-3 5-3 9h3m0-9v18'],
  hallway:['Hallway','M4 20V4h7v16m2 0V4h7v16M4 20h16m-3-8h.01m-10 0h.01'],
  closet:['Closet','M4 3h16v18H4zm8 0v18m-3-10v2m6-2v2'],
  utility:['Utility room','M4 3h16v18H4zM4 8h16m-12-3h.01m3 0h.01M16 14a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z'],
  kids:['Kids room','M6 4h12v16H6zM9 8h6m-6 4h6m-6 4h4'],
  garage:['Garage','m3 12 3-6h12l3 6v6H3zm0 0h18m-15 2h2m8 0h2M4 18v2m16-2v2'],
  stairs:['Stairs','M3 20h6v-5h5v-5h5V5h2M3 20v1'],
  balcony:['Balcony','M3 10h18M4 10v10m4-10v10m4-10v10m4-10v10m4-10v10M3 20h18M12 3v3m5-2-2 2M7 4l2 2'],
}

export function roomIcon(key) {
  const [,path] = Object.hasOwn(roomIcons,key) ? roomIcons[key] : roomIcons.room
  return `<svg class="room-glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`
}

const words = {
  'Read-only view':['Podgląd bez sterowania','Schreibgeschützte Ansicht'],
  'No dashboard access':['Brak dostępu do danych widżetu','Kein Zugriff auf die Kartendaten'],
  'Enable the Smart Cleaning integration in Home Assistant':['Włącz integrację Smart Cleaning w Home Assistant','Aktiviere die Smart-Cleaning-Integration in Home Assistant'],
  'Overview':['Przegląd','Übersicht'], 'Smart Cleaning room':['Pokój Smart Cleaning','Smart-Cleaning-Raum'],
  'Robot':['Robot','Roboter'], 'Automation':['Automatyka','Automatik'], 'Enable':['Włącz','Aktivieren'],
  'Disable':['Wyłącz','Deaktivieren'], 'On':['Włączona','An'], 'Off':['Wyłączona','Aus'],
  'Start time':['Godzina od','Beginn'], 'End time':['Godzina do','Ende'], 'Save hours':['Zapisz godziny','Zeiten speichern'],
  'Queue':['Kolejka','Warteschlange'], 'Queue cleaning':['Dodaj do kolejki','Einreihen'], 'Cancel':['Anuluj','Abbrechen'],
  'No jobs queued':['Kolejka jest pusta','Warteschlange ist leer'], 'Cleaning now':['Bieżące zadanie','Aktuelle Aufgabe'],
  'Return to dock':['Wróć do stacji','Zur Station'], 'Estimated finish':['Szacowany koniec','Voraussichtliches Ende'],
  'Room':['Pokój','Raum'], 'Cleaning mode':['Tryb sprzątania','Reinigungsmodus'], 'vacuum':['Odkurzanie','Saugen'],
  'quick':['Quick','Quick'], 'quiet':['Quiet','Quiet'], 'lowEnergy':['Low Energy','Low Energy'], 'autoMop':['AutoMop','AutoMop'],
  'vacuumThenMop':['Najpierw odkurzanie, potem mycie','Erst saugen, dann wischen'],
  'mop':['Mycie','Wischen'], 'both':['Odkurzanie i mycie','Saugen und Wischen'],
  'Last vacuumed':['Ostatnie odkurzanie','Zuletzt gesaugt'], 'Last mopped':['Ostatnie mycie','Zuletzt gewischt'],
  'Room use':['Czas obecności','Anwesenheitszeit'], 'Vacancy':['Czas bez obecności','Abwesenheit'],
  'Minimum interval':['Minimalny odstęp','Mindestabstand'], 'Offline':['Brak połączenia','Offline'],
  'occupied':['Zajęty','Belegt'], 'vacant':['Wolny','Frei'], 'unknown':['Nieznany','Unbekannt'],
  'docked':['W stacji','An der Station'], 'cleaning':['Sprząta','Reinigt'], 'returning':['Wraca','Kehrt zurück'],
  'idle':['Bezczynny','Leerlauf'], 'paused':['Wstrzymany','Pausiert'], 'error':['Błąd','Fehler'],
  'Room automation paused':['Automatyka pokoju wstrzymana','Raumautomatik pausiert'],
  'Automation disabled':['Automatyka wyłączona','Automatik deaktiviert'],
  'Outside cleaning hours':['Poza godzinami sprzątania','Außerhalb der Reinigungszeit'],
  'Waiting for the door to open':['Oczekiwanie na otwarcie drzwi','Wartet auf offene Tür'],
  'Waiting for the room to stay empty':['Oczekiwanie na pusty pokój','Wartet auf freien Raum'],
  'Waiting for more room use':['Za krótki czas obecności','Anwesenheitsdauer noch zu kurz'],
  'Minimum interval between attempts':['Minimalny odstęp między próbami','Mindestabstand zwischen Versuchen'],
  'Motion or presence detected':['Wykryto obecność','Präsenz erkannt'],
  'Presence data unavailable':['Brak danych o obecności','Präsenzdaten fehlen'],
  'Set a Dreame segment ID':['Uzupełnij identyfikator segmentu Dreame','Dreame-Segment-ID eintragen'],
  'Ready':['Gotowy','Bereit'],
  'Open Smart Cleaning':['Otwórz Smart Cleaning','Smart Cleaning öffnen'],
  'Connect to Smart Cleaning':['Łączenie ze Smart Cleaning','Verbindung zu Smart Cleaning'],
  'Smart Cleaning panel not found':['Nie znaleziono panelu Smart Cleaning','Smart-Cleaning-Panel fehlt'],
  'Administrator access is required':['Potrzebne są uprawnienia administratora','Administratorzugriff erforderlich'],
  'Room not found. Check room_id in the card configuration.':['Nie znaleziono pokoju. Sprawdź room_id w konfiguracji karty.','Raum fehlt. Prüfe room_id in der Kartenkonfiguration.'],
  'Return the robot to its dock?':['Odesłać robota do stacji?','Roboter zur Station zurückschicken?'],
  'Add presence sensors before enabling room automation':['Dodaj czujniki obecności, aby włączyć automatykę pokoju.','Füge Präsenzsensoren hinzu, bevor du die Raumautomatik aktivierst.'],
  'Demo':['Demo','Demo'], 'Start room default':['Sprzątaj domyślnie','Standardreinigung starten'],
  'Vacuum now':['Odkurz','Jetzt saugen'], 'Vacuum and mop':['Odkurz i umyj','Saugen und wischen'],
}
const decode = value => String(value ?? '').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[char])
const sessions = new Map()
const latest = new Map()

async function openIngress(hass,slug) {
  const info=await hass.callWS({type:'supervisor/ingress/info',slug})
  const url=info.ingress_url
  if (typeof url!=='string' || !/^\/api\/hassio_ingress\/[a-zA-Z0-9_-]+\/?$/.test(url)) {
    throw new Error('Smart Cleaning panel not found')
  }
  const {session}=await hass.callWS({type:'supervisor/ingress/session',slug})
  if (typeof session!=='string' || !/^[a-zA-Z0-9_-]+$/.test(session)) throw new Error('Invalid Home Assistant ingress session')
  document.cookie=`ingress_session=${session};path=/api/hassio_ingress/;SameSite=Strict${location.protocol==='https:'?';Secure':''}`
  return url.replace(/\/?$/,'/')
}

async function request(hass,slug,path,body) {
  for (let attempt=0;attempt<2;attempt++) {
    if (!sessions.has(slug)) {
      sessions.set(slug,openIngress(hass,slug).catch(error=>{sessions.delete(slug);throw error}))
    }
    const root=await sessions.get(slug)
    const result=await fetch(root+path,body?{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),
    }:undefined)
    if (attempt===0 && [401,403].includes(result.status)) {sessions.delete(slug);continue}
    const data=await result.json()
    if (!result.ok) throw new Error(data.error || `HTTP ${result.status}`)
    return data
  }
}

function getState(hass,slug) {
  const now=Date.now()
  if (now-(latest.get(slug)?.at ?? 0)<1500) return latest.get(slug).promise
  const promise=request(hass,slug,'api/dashboard')
  latest.set(slug,{at:now,promise})
  return promise
}

export function demoStatus(labels={}) {
  const kitchen=labels.kitchen ?? 'Kitchen', living=labels.living ?? 'Living room'
  return {connected:true,robot:'cleaning',enabled:true,start:'08:00',end:'21:00',modes:['vacuum','mop','both','vacuumThenMop'],
    active:{id:'demo-active',roomId:'demo-living',name:living,mode:'vacuum'},
    queue:[{id:'demo-queue',roomId:'demo-kitchen',name:kitchen,mode:'both'}],
    rooms:[{id:'demo-living',name:living,mode:'vacuumThenMop',enabled:true,occupancy:'vacant',rule:'Ready',lastVacuum:Date.now()-86400000,
      progress:{activity:{elapsed:2400000,target:3600000},vacancy:{elapsed:600000,target:600000},interval:{elapsed:1800000,target:3600000}}},
    {id:'demo-kitchen',name:kitchen,enabled:true,occupancy:'vacant',rule:'Ready'}],finish:Date.now()+1800000}
}

const styles=`
  ha-card{display:block}
  .content{padding:0 16px 16px;display:grid;gap:12px;color:var(--primary-text-color,#202b27)}
  .robot-icon{display:inline-grid;place-items:center;width:34px;height:34px;border-radius:50%;background:var(--secondary-background-color,#e4eee8);color:var(--primary-color,#22765d);flex:none}
  .robot-icon svg{width:24px;height:24px}
  .robot-icon.moving svg{animation:smart-cleaning-roll 2.2s ease-in-out infinite}
  @keyframes smart-cleaning-roll{0%,100%{transform:translateX(-2px) rotate(-12deg)}50%{transform:translateX(2px) rotate(12deg)}}
  @media (prefers-reduced-motion:reduce){.robot-icon.moving svg{animation:none}}
  .head .room-glyph{width:24px;height:24px;flex:none;color:var(--primary-color,#22765d)}
  .head{padding:16px;display:flex;align-items:center;gap:8px;font-size:1.15rem;font-weight:650}
  .row{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
  .label{color:var(--secondary-text-color,#4c665c)}
  .tag{border-radius:1rem;background:var(--secondary-background-color,#e4eee8);padding:3px 9px;font-size:.85em}
  button,input,select{box-sizing:border-box;font:inherit;color:inherit;background:var(--card-background-color,#fff);border:1px solid var(--divider-color,#cad9d0);border-radius:8px;padding:6px 8px;max-width:100%}
  button{cursor:pointer;display:inline-flex;align-items:center;gap:.3rem}
  button:disabled{opacity:.5;cursor:default}
  button:focus-visible,input:focus-visible,select:focus-visible,a:focus-visible{outline:2px solid var(--primary-color,#22765d);outline-offset:2px}
  .primary{background:var(--primary-color,#22765d);color:var(--text-primary-color,#fff);border-color:transparent}
  .schedule,.actions{display:flex;align-items:end;gap:8px;flex-wrap:wrap}
  label{display:grid;gap:3px;font-size:.9em}
  .group{border-top:1px solid var(--divider-color,#dce8df);padding-top:10px;display:grid;gap:6px}
  ul{margin:0;padding:0;list-style:none;display:grid;gap:5px}
  progress{width:100%;height:.65rem;accent-color:var(--primary-color,#22765d)}
  a{color:var(--primary-color,#22765d)}
  p{margin:0}
  .problem{color:var(--error-color,#a92820)}
`

class SmartCleaningCard extends HTMLElement {
  constructor() {
    super()
    this.attachShadow({mode:'open'})
    this.shadowRoot.addEventListener('click',event=>this.clickAction(event))
    this.shadowRoot.addEventListener('change',event=>{
      if (event.target.name==='mode') this.mode=event.target.value
      if (event.target.name==='room') this.room=event.target.value
    })
  }
  setConfig(config) {
    if (this.localName===types.room && !config.room_id) throw new Error('room_id is required')
    this.config=config
    if (config.demo) this.data=demoStatus(config.labels)
    this.render()
    void this.refresh()
  }
  set hass(value) {
    const changed=this.language!==value?.language
    this._hass=value
    this.language=value?.language
    if (changed) this.render()
    if (!this.data || changed) void this.refresh()
  }
  get slug() {
    const valid=key=>typeof key==='string' && /^(?:[a-z0-9]+_)?smart_cleaning$/.test(key)
    return valid(this.config?.addon) ? this.config.addon : Object.keys(this._hass?.panels ?? {}).find(valid)
  }
  connectedCallback() {
    this.render()
    void this.refresh()
    this.timer=setInterval(()=>void this.refresh(),8000)
  }
  disconnectedCallback() {clearInterval(this.timer)}
  getCardSize() {return this.localName===types.room ? 5 : 6}
  tr(key) {
    const lang=(this.config?.language ?? this.language ?? 'en').toLowerCase().split(/[-_]/)[0]
    return decode(words[key]?.[{pl:0,de:1}[lang]] ?? key)
  }
  time(value) {
    return value ? decode(new Intl.DateTimeFormat(this.language ?? 'en',{dateStyle:'short',timeStyle:'short',timeZone:this.data?.timeZone ?? undefined}).format(value)) : '—'
  }
  async refresh(force=false) {
    if (!this.isConnected || !this.config || this.config.demo || !this._hass || this.fetching || this.sending) return
    const limited = this._hass.user?.is_admin !== true
    if (!limited && !this.slug) {this.error='Smart Cleaning panel not found';return this.render()}
    this.fetching=true
    const previous=this.data
    const error=this.error
    try {
      this.data=limited ? await this._hass.callWS({type:'smart_cleaning/status'}) : await getState(this._hass,this.slug)
      this.error=this.data.accessDenied ? 'No dashboard access' : ''
      if (this.data.accessDenied) this.data=null
      else if (limited) this.data={...this.data,limited:true}
    }
    catch (error) {this.error=limited && error.code==='unknown_command' ? 'Enable the Smart Cleaning integration in Home Assistant' : error.message || String(error);this.data=null}
    finally {this.fetching=false}
    const editing=this.shadowRoot.activeElement?.matches('input,select')
    if (force || (!editing && (previous!==this.data || error!==this.error))) this.render()
  }
  button(action,label,{disabled=false,id='',primary=false,mode=''}={}) {
    return `<button type="button" data-action="${action}" data-id="${decode(id)}" data-mode="${mode}"
      ${primary?'class="primary"':''} ${disabled?'disabled':''}>${this.tr(label)}</button>`
  }
  modes() {
    const modes=this.data.modes
    this.mode=modes.includes(this.mode)?this.mode:modes[0]
    const options=modes.map(mode=>`<option value="${mode}" ${mode===this.mode?'selected':''}>${this.tr(mode)}</option>`).join('')
    return `<label><span>${this.tr('Cleaning mode')}</span><select name="mode" ${modes.length?'':'disabled'}>${options}</select></label>`
  }
  queue(roomId) {
    const jobs=this.data.queue.filter(job=>!roomId || job.roomId===roomId)
    return `<div class="group"><strong>${this.tr('Queue')}</strong>
    ${jobs.length?`<ul>${jobs.map(job=>`<li class="row"><span>${decode(job.name)} · ${this.tr(job.mode)}</span>
      ${this.button('cancel','Cancel',{id:job.id,disabled:!this.data.connected})}</li>`).join('')}</ul>`:`<p class="label">${this.tr('No jobs queued')}</p>`}
    </div>`
  }
  active(roomId) {
    const job=this.data.active
    if (!job || (roomId && roomId!==job.roomId && !job.roomIds?.includes(roomId))) return ''
    return `<div class="group"><div class="row"><strong>${this.tr('Cleaning now')}</strong>
      ${this.button('stop','Return to dock',{id:job.id,disabled:job.stopRequested || !this.data.connected})}</div>
      <p>${decode(job.name)} · ${this.tr(job.mode)}</p></div>`
  }
  system() {
    const s=this.data
    const choices=s.rooms.filter(room=>!room.segmentProblem)
    this.room=choices.some(room=>room.id===this.room)?this.room:choices[0]?.id
    const rooms=choices.map(room=>`<option value="${decode(room.id)}" ${room.id===this.room?'selected':''}>${decode(room.name)}</option>`).join('')
    return `<div class="row"><span class="label">${this.tr('Robot')}</span><span class="tag">${this.tr(s.connected?s.robot || 'unknown':'Offline')}</span></div>
      <div class="row"><span>${this.tr('Automation')} · ${this.tr(s.enabled?'On':'Off')}</span>
      ${this.button('system-toggle',s.enabled?'Disable':'Enable',{disabled:!s.connected})}</div>
      <div class="schedule"><label><span>${this.tr('Start time')}</span><input type="time" name="start" value="${decode(s.start)}"></label>
      <label><span>${this.tr('End time')}</span><input type="time" name="end" value="${decode(s.end)}"></label>
      ${this.button('hours','Save hours',{disabled:!s.connected})}</div>
      <div class="actions"><label><span>${this.tr('Room')}</span><select name="room">${rooms}</select></label>
      ${this.modes()}${this.button('queue','Queue cleaning',{disabled:!s.connected || !choices.length || !s.modes.length,primary:true})}</div>
      ${this.active()}${this.queue()}
      ${s.finish?`<div class="row"><span>${this.tr('Estimated finish')}</span><strong>${this.time(s.finish)}</strong></div>`:''}`
  }
  roomView(room) {
    if (!room) return `<p class="problem">${this.tr('Room not found. Check room_id in the card configuration.')}</p>`
    const {connected,modes}=this.data
    return `<div class="row"><span class="tag">${this.tr(connected?room.occupancy:'Offline')}</span><span>${this.tr(room.rule)}</span></div>
      <div class="row"><span>${this.tr('Automation')} · ${this.tr(room.enabled?'On':'Off')}</span>
      ${this.button('room-toggle',room.enabled?'Disable':'Enable',{id:room.id,disabled:!connected})}</div>
      <div class="row"><span class="label">${this.tr('Last vacuumed')}</span><span>${this.time(room.lastVacuum)}</span></div>
      <div class="row"><span class="label">${this.tr('Last mopped')}</span><span>${this.time(room.lastMop)}</span></div>
      ${Object.entries(room.progress ?? {}).map(([key,{elapsed,target}])=>{
        const label=this.tr({activity:'Room use',vacancy:'Vacancy',interval:'Minimum interval'}[key])
        return `<div><div class="row"><span class="label">${label}</span><small>${Math.ceil(elapsed/60000)} / ${Math.ceil(target/60000)} min</small></div>
        <progress aria-label="${label}" value="${target?elapsed:1}" max="${target||1}"></progress></div>`
      }).join('')}
      <div class="actions">
      ${this.button('queue','Vacuum now',{id:room.id,mode:'vacuum',disabled:!connected || Boolean(room.segmentProblem) || !modes.includes('vacuum'),primary:true})}
      ${this.button('queue','Vacuum and mop',{id:room.id,mode:'both',disabled:!connected || Boolean(room.segmentProblem) || !modes.includes('both')})}
      ${!['vacuum','both'].includes(room.mode) && modes.includes(room.mode)
        ? this.button('queue','Start room default',{id:room.id,mode:room.mode,disabled:!connected || Boolean(room.segmentProblem)}) : ''}</div>
      ${this.active(room.id)}${this.queue(room.id)}`
  }
  readOnlyView(scoped,room) {
    const data=this.data
    if (scoped && !room) return `<p>${this.tr('Room not found. Check room_id in the card configuration.')}</p>`
    return `<small>${this.tr('Read-only view')}</small>
      <div class="row"><span>${this.tr('Robot')}</span><span class="tag">${this.tr(data.connected ? data.robot || 'unknown' : 'Offline')}</span></div>
      ${(scoped ? [room] : data.rooms).map(item=>`<div class="group">
        ${scoped ? '' : `<strong>${decode(item.name)}</strong>`}
        ${data.active?.roomIds.includes(item.id) ? `<p>${this.tr('Cleaning now')} · ${this.tr(data.active.mode)}</p>` : ''}
        <div class="row"><span>${this.tr('Last vacuumed')}</span><span>${this.time(item.lastVacuum)}</span></div>
        <div class="row"><span>${this.tr('Last mopped')}</span><span>${this.time(item.lastMop)}</span></div>
      </div>`).join('')}`
  }
  render() {
    if (!this.config) return
    const scoped=this.localName===types.room
    const room=scoped && this.data?.rooms.find(item=>item.id===this.config.room_id)
    const title=decode(this.config.title || room?.name || (scoped?'Smart Cleaning room':'Smart Cleaning'))
    const moving=this.data?.connected && ['cleaning','returning'].includes(this.data.robot)
    const robot=`<span class="robot-icon ${moving?'moving':''}" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round">
      <circle cx="12" cy="12" r="9"/><path d="M5 16h14M9 10h6"/><circle cx="12" cy="7" r="1"/></svg></span>`
    this.shadowRoot.innerHTML=`<style>${styles}</style><ha-card>
      <header class="head">${robot}${scoped&&room?roomIcon(room.icon):''}${title}${this.config.demo?`<span class="tag">${this.tr('Demo')}</span>`:''}</header>
      <div class="content">
      ${this.error?`<p class="problem" role="status">${this.tr(this.error)}</p>`:''}
      ${this.data?(this.data.limited?this.readOnlyView(scoped,room):scoped?this.roomView(room):this.system()):this.error?'':`<p>${this.tr('Connect to Smart Cleaning')}</p>`}
      ${this.slug && !this.config.demo && this._hass?.user?.is_admin?`<p><a href="/${encodeURIComponent(this.slug)}">${this.tr('Open Smart Cleaning')}</a></p>`:''}
      </div></ha-card>`
  }
  async clickAction(event) {
    const button=event.target.closest('button[data-action]')
    if (!button || button.disabled || this.sending || (!this.config.demo && !this._hass?.user?.is_admin)) return
    const {action,id}=button.dataset
    const s=this.data
    let command=action,value={id}
    if (action==='queue') value={ids:[id||this.room],mode:button.dataset.mode || this.mode}
    if (action==='room-toggle') value={id,enabled:!s.rooms.find(room=>room.id===id)?.enabled}
    if (action==='hours' || action==='system-toggle') {
      command='schedule'
      const start=this.shadowRoot.querySelector('[name=start]').value
      const end=this.shadowRoot.querySelector('[name=end]').value
      if (action==='hours' && (!start || !end)) return
      value=action==='hours'?{start,end}:{enabled:!s.enabled}
    }
    if (action==='stop' && !this.config.demo && !confirm(this.tr('Return the robot to its dock?'))) return
    if (this.config.demo) {
      if (command==='schedule') Object.assign(s,value)
      if (action==='queue') s.queue.push({id:Math.random().toString(),roomId:value.ids[0],name:s.rooms.find(room=>room.id===value.ids[0])?.name,mode:value.mode})
      if (action==='cancel') s.queue=s.queue.filter(job=>job.id!==id)
      if (action==='room-toggle') s.rooms.find(room=>room.id===id).enabled=value.enabled
      if (action==='stop') {s.active=null;s.robot='docked'}
      this.render()
      return
    }
    this.sending=true
    button.disabled=true
    try {
      await request(this._hass,this.slug,'api/action',{action:command,value})
      latest.delete(this.slug)
      this.error=''
    } catch (error) {
      this.error=error.message || String(error)
      return this.render()
    } finally {this.sending=false}
    await this.refresh(true)
  }
}

for (const [kind,type] of Object.entries(types)) {
  if (!customElements.get(type)) {
    customElements.define(type,class extends SmartCleaningCard {})
    window.customCards ??= []
    window.customCards.push({type,name:kind==='room'?'Smart Cleaning room':'Smart Cleaning',description:'Dreame cleaning status and controls'})
  }
}

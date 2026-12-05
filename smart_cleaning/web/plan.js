let draft, building = [], selected = '', image, imageSource = '', generation = 0

export function resetPlan() {
  draft = undefined
  building = []
  selected = ''
  image = undefined
  imageSource = ''
  generation++
}

export function mountPlan({model,node,t,escape,option,send,date,duration,notify}) {
  const panel = node('floor-plan')
  if (!panel) return
  draft ??= structuredClone(model.floorPlan)
  if (!model.rooms.some(room => room.id === selected)) selected = model.rooms[0]?.id ?? ''
  const canvas = node('plan-canvas')
  const context = canvas.getContext('2d')
  const statuses = node('plan-route')
  const names = new Map(model.rooms.map(room=>[room.id,room.name]))
  const visits = model.route.visits
  const picker = node('plan-room')
  picker.innerHTML = model.rooms.map(room=>option(room.id,escape(room.name),selected)).join('')
  const centroid = shape => shape.points.reduce(([x,y],[px,py])=>[x+px/shape.points.length,y+py/shape.points.length],[0,0])

  function draw() {
    const width=canvas.width, height=canvas.height
    const px=([x,y])=>[x*width,y*height]
    context.clearRect(0,0,width,height)
    context.fillStyle='#edf2ee'
    context.fillRect(0,0,width,height)
    if (image && imageSource === draft.image) context.drawImage(image,0,0,width,height)
    for (const shape of [...draft.shapes,{roomId:selected,points:building,open:true}]) {
      if (!shape.points.length || !names.has(shape.roomId)) continue
      context.beginPath()
      for (const [index,point] of shape.points.entries()) context[index?'lineTo':'moveTo'](...px(point))
      if (!shape.open) {
        context.closePath()
        context.fillStyle=shape.roomId===selected?'#57a38c77':'#85b9a255'
        context.fill()
      }
      context.strokeStyle='#225a49'
      context.lineWidth=3
      context.stroke()
      if (shape.open) {
        for (const point of shape.points) {
          context.beginPath()
          context.arc(...px(point),5,0,Math.PI*2)
          context.fillStyle='#225a49'
          context.fill()
        }
      } else {
        const [x,y]=px(centroid(shape))
        context.font='bold 17px system-ui'
        context.textAlign='center'
        context.lineWidth=4
        context.strokeStyle='#fff'
        context.strokeText(names.get(shape.roomId),x,y+28)
        context.fillStyle='#182a23'
        context.fillText(names.get(shape.roomId),x,y+28)
      }
    }
    const route = visits.map((visit,index)=>{
      const shape=draft.shapes.find(shape=>shape.roomId===visit.roomId)
      return shape && {point:px(centroid(shape)),index}
    })
    for (let i=1;i<route.length;i++) {
      if (!route[i-1] || !route[i]) continue
      const [x,y]=route[i-1].point, [endX,endY]=route[i].point
      const length=Math.hypot(endX-x,endY-y)
      if (length<40) continue
      const dx=(endX-x)/length,dy=(endY-y)/length
      const tipX=endX-dx*19,tipY=endY-dy*19
      context.beginPath()
      context.moveTo(x+dx*18,y+dy*18)
      context.lineTo(tipX,tipY)
      context.lineTo(tipX-dx*12-dy*6,tipY-dy*12+dx*6)
      context.moveTo(tipX,tipY)
      context.lineTo(tipX-dx*12+dy*6,tipY-dy*12-dx*6)
      context.lineWidth=7
      context.strokeStyle='#fff'
      context.stroke()
      context.lineWidth=3.5
      context.strokeStyle='#145994'
      context.stroke()
    }
    for (const marker of route.filter(Boolean)) {
      const [x,y]=marker.point
      context.beginPath()
      context.arc(x,y,15,0,Math.PI*2)
      context.fillStyle='#145994'
      context.fill()
      context.fillStyle='white'
      context.font='bold 16px system-ui'
      context.textAlign='center'
      context.fillText(marker.index+1,x,y+5)
    }
  }

  function loadBackground() {
    if (!draft.image) {
      image=undefined
      imageSource=''
      canvas.height=620
      draw()
      return
    }
    if (image && imageSource === draft.image) {
      canvas.height=Math.round(canvas.width*image.height/image.width)
      draw()
      return
    }
    const next=new Image()
    const source=draft.image
    next.onload=()=>{
      if (!panel.isConnected || draft?.image!==source) return
      image=next
      imageSource=source
      canvas.height=Math.round(canvas.width*next.height/next.width)
      draw()
    }
    next.src=source
    draw()
  }

  async function importPhoto(file) {
    if (!/^image\//.test(file?.type ?? '')) return notify('Choose an image file')
    const stamp=++generation
    panel.dataset.loading='true'
    try {
      const bitmap=await createImageBitmap(file)
      const buffer=document.createElement('canvas')
      const scale=Math.min(1,1400/Math.max(bitmap.width,bitmap.height))
      buffer.width=Math.max(1,Math.round(bitmap.width*scale))
      buffer.height=Math.max(1,Math.round(bitmap.height*scale))
      if (buffer.height/buffer.width>5 || buffer.width/buffer.height>5) {
        bitmap.close()
        return notify('Choose a photo with a less extreme aspect ratio')
      }
      const brush=buffer.getContext('2d')
      brush.fillStyle='#fff'
      brush.fillRect(0,0,buffer.width,buffer.height)
      brush.drawImage(bitmap,0,0,buffer.width,buffer.height)
      bitmap.close()
      const photo=buffer.toDataURL('image/jpeg',.78)
      if (photo.length>650000) return notify('The background image is too large')
      if (!panel.isConnected || stamp!==generation) return
      draft.image=photo
      loadBackground()
    } catch {notify('Could not open the image')}
    finally {if (stamp===generation) delete panel.dataset.loading}
  }

  node('plan-photo').onchange=event=>void importPhoto(event.target.files[0])
  node('plan-no-photo').onclick=()=>{generation++;delete panel.dataset.loading;draft.image='';loadBackground()}
  panel.onpaste=event=>{
    const file=Array.from(event.clipboardData?.files ?? []).find(file=>file.type.startsWith('image/'))
    if (file) {event.preventDefault();void importPhoto(file)}
  }
  picker.onchange=()=>{selected=picker.value;building=[];draw()}
  canvas.onclick=event=>{
    if (!selected || building.length>=100) return
    const bounds=canvas.getBoundingClientRect()
    building.push([(event.clientX-bounds.left)/bounds.width,(event.clientY-bounds.top)/bounds.height])
    draw()
  }
  node('plan-undo').onclick=()=>{building.pop();draw()}
  node('plan-outline').onclick=()=>{
    if (building.length<3) return notify('Mark at least three corners')
    draft.shapes=draft.shapes.filter(shape=>shape.roomId!==selected)
    draft.shapes.push({roomId:selected,points:building})
    building=[]
    draw()
  }
  node('plan-remove').onclick=()=>{draft.shapes=draft.shapes.filter(shape=>shape.roomId!==selected);building=[];draw()}
  node('plan-save').onclick=()=>{
    if (building.length) return notify('Close or undo the unfinished outline first')
    const saved=draft
    void send('floor-plan',saved,()=>resetPlan())
  }
  statuses.innerHTML=visits.length ? `<ol>${visits.map(visit=>`<li><strong>${escape(visit.name)}</strong> · ${visit.active?t('Cleaning now')+' · ':''}${t(visit.mode)} ·
    ${visit.estimated ? duration(visit.estimated) : t('No duration estimate')}
    ${visit.finish ? ' · '+t('Estimated finish')+' '+date(visit.finish) : ''}
    ${visit.provisional ? ' · '+t('Automatic candidate') : ''}</li>`).join('')}</ol>
    <p><strong>${t('Estimated finish')}</strong> · ${model.route.finish?date(model.route.finish):t('No finish estimate')}</p>` : `<p>${t('No queued rooms')}</p>`
  loadBackground()
}

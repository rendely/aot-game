import {DEFAULT_GAS} from './gas.js'
import {routes as innerRoutes} from './city.js'
import {outerRoutes} from './bellwater.js'
import {gate,LIMIT} from './world.js'
import {stage,tick} from './stage.js'
import {quality} from './lighting.js'
import {Flight,curveDefaults,curveKey,DEFAULT_GRAPPLE_RANGE,DEFAULT_GRAPPLE_ANGLE,DEFAULT_GRAPPLE_SPEED,DEFAULT_RELEASE_ANGLE} from './flight.js'
import {JUMP_BUFFER,DEFAULT_JUMP_BIAS,DEFAULT_WALL_REBOUND} from './jump.js'
import {Instruments} from './view.js'
import {DEFAULT_TURN_TIME} from './combat.js'
import {AudioEngine} from './audio.js'
import {clamp} from './math.js'

const $=id=>document.getElementById(id)
const routes=[...innerRoutes,...outerRoutes]
const defaults={...curveDefaults,graphics:'balanced',flow:true,heights:true,sensitivity:1.8,pull:1.65,grappleRange:DEFAULT_GRAPPLE_RANGE,
  grappleAngle:DEFAULT_GRAPPLE_ANGLE,grappleSpeed:DEFAULT_GRAPPLE_SPEED,releaseAngle:DEFAULT_RELEASE_ANGLE,
  boost:1.85,jumpBias:DEFAULT_JUMP_BIAS,wallRebound:DEFAULT_WALL_REBOUND,
  gasCapacity:DEFAULT_GAS,gravity:1.6,assist:true,chain:false,reticles:true,markers:true,motion:true,distortion:true,bulletTime:true,tricks:true,music:70,sound:true,titans:true,turnTime:DEFAULT_TURN_TIME}
const curveHints={
  constant:'Steady pull from the moment the hook lands.',
  burst:'Catch fast at 175% pull, then ease to 75% over 0.5 s.',
  ramp:'Ease into the swing, reaching full pull in 0.2 s.'
}
const rangeHints={
  grappleSpeed:'Sets launch and return speed. Hook pull starts on contact.',
  releaseAngle:'Each hook releases when its rope turns past this angle from launch. Lower it to coast sooner.',
  jumpBias:'At speed, hold WASD to aim or tap Space alone for height.',
  wallRebound:'Lower for more lift. At 100%, you bounce back at full impact speed.'
}
const fields=[
  ['pull','Hook pull',0,4,.01],['grappleSpeed','Grapple speed',80,1000,10],
  ['grappleRange','Max grapple range',20,300,5],
  ['grappleAngle','Grapple V angle',4,80,1],
  ['releaseAngle','Grapple release angle',0,180,1],
  ['gasCapacity','Gas capacity',25,300,5],
  ['boost','Boost thrust',.4,9],['jumpBias','Jump bias',0,90,1],['wallRebound','Wall rebound',0,100,1],
  ['gravity','Gravity',.4,1.6],['sensitivity','Mouse sensitivity',.25,2.5],
  ['turnTime','Titan 180° turn time',.5,8,.1],
  ['assist','Aim assist'],['chain','Auto-chain hooks'],['reticles','Show reticles (H)'],
  ['markers','Show anchor markers'],['tricks','Aerial flips & spins'],
  ['bulletTime','Bullet time on locked strikes'],['motion','Camera roll, speed zoom & trails'],
  ['distortion','Jet heat shimmer & strike distortion'],
  ['music','Combat music',0,100,1]
]
const settings={...defaults}
try{
  const saved=JSON.parse(localStorage.getItem('updraft.v1'))
  if(typeof saved?.graphics==='string'&&Object.hasOwn(quality,saved.graphics))settings.graphics=saved.graphics
  for(const key of Object.keys(curveDefaults)){
    if(typeof saved?.[key]==='string'&&Object.hasOwn(curveHints,saved[key]))settings[key]=saved[key]
  }
  for(const [key,,min,max] of [...fields,['sound'],['flow'],['heights'],['titans']]){
    if(typeof saved?.[key]===typeof defaults[key]){
      settings[key]=typeof defaults[key]==='number'?clamp(saved[key],min,max):saved[key]
    }
  }
}catch{}
function save(){
  try{localStorage.setItem('updraft.v1',JSON.stringify(settings))}catch{}
}
function soundIcon(){
  $('sound').setAttribute('aria-pressed',String(settings.sound))
  $('sound').title=settings.sound?'Mute sound (M)':'Enable sound (M)'
}
function showCurve(){
  const curve=settings[curveKey(settings)]
  $('curveModel').textContent=settings.flow?'Flow':'Classic'
  for(const choice of document.getElementsByName('curve'))choice.checked=choice.value===curve
  $('curveHint').textContent=settings.pull===0?'At 0× the cable swings freely. Raise Hook pull to use a curve.':curveHints[curve]
}
function showDistortion(){
  const control=$('distortion')
  control.disabled=settings.graphics==='performance'||!settings.motion
  control.checked=!control.disabled&&settings.distortion
  control.parentElement.title=control.disabled?'Enable camera motion and choose Balanced or High graphics.':''
}
function showReticles(){
  $('reticles').checked=settings.reticles
  $('markers').disabled=!settings.reticles
  $('markers').checked=settings.reticles&&settings.markers
}
function options(){
  $('options').replaceChildren()
  soundIcon()
  for(const [key,label,min,max,step=.05] of fields){
    const row=document.createElement('label')
    row.textContent=label
    const input=document.createElement('input')
    if(min!==undefined){
      row.className='range'
      const readout=document.createElement('output')
      Object.assign(input,{type:'range',min,max,step,value:settings[key]})
      input.setAttribute('aria-label',label)
      const update=()=>{
        const value=settings[key]
        if(key==='music')readout.textContent=value+'%'
        else if(key==='jumpBias')readout.textContent=value+'% direction · '+(100-value)+'% up'
        else if(key==='wallRebound')readout.textContent=value+'%'
        else if(key==='gasCapacity')readout.textContent=value+' units'
        else if(key==='turnTime')readout.textContent=value.toFixed(1)+' s'
        else if(key==='grappleSpeed')readout.textContent=value+' m/s'
        else if(key==='grappleRange')readout.textContent=value+' m'
        else if(key==='releaseAngle')readout.textContent=value===180?'180° · Off':value+'°'
        else if(key==='grappleAngle'){
          readout.className='grappleAngle'
          readout.style.setProperty('--half-angle',value/2+'deg')
          readout.textContent=value+'° · '+value/2+'° per side'
        }
        else readout.textContent=value.toFixed(2)+'×'
        input.setAttribute('aria-valuetext',readout.textContent)
      }
      update()
      input.oninput=()=>{
        const wasPassive=settings.pull===0
        settings[key]=Number(input.value)
        update()
        if(wasPassive!==(settings.pull===0))showCurve()
        save()
      }
      row.append(readout)
    }else{
      row.className='toggle'
      input.type='checkbox'
      input.id=key
      input.checked=settings[key]
      input.onchange=()=>{settings[key]=input.checked;save()}
    }
    row.append(input)
    if(rangeHints[key]){
      const hint=document.createElement('span')
      hint.className='jumpHint'
      hint.textContent=rangeHints[key]
      row.append(hint)
    }
    $('options').append(row)
  }
  showDistortion()
  showReticles()
}
function init(){
  const canvas=$('view')
  const game=stage(canvas,settings.heights,settings.graphics)
  const {combat}=game
  const sound=new AudioEngine(settings)
  const flight=new Flight(game.world,settings,sound,game.cam,combat)
  flight.onHookContact=game.hookContact
  const hud=new Instruments($('hud'))
  let playing=false,intro=true,locked=false,waiting=false,freeCursor=false
  let route=0,dirty=true,outer=false
  let animationTime=0,gameTime=0,accumulator=0,prev=performance.now(),timer
  const step=1/120
  const resize=()=>{
    dirty=true
    game.resize()
    hud.resize(innerWidth,innerHeight)
  }
  window.addEventListener('resize',resize)
  resize()
  options()
  $('options').onchange=()=>{showDistortion();showReticles();dirty=true}
  function notice(message){
    $('notice').textContent=message
    $('notice').style.opacity=1
    clearTimeout(timer)
    timer=setTimeout(()=>$('notice').style.opacity=0,2850)
  }
  function showGas(){
    const percent=Math.ceil(100*flight.gasFraction)
    const tank=$('gas')
    tank.setAttribute('aria-valuenow',String(percent))
    tank.dataset.low=String(percent<=25)
    $('gasValue').textContent=percent?percent+'%':'EMPTY'
    $('gasFill').style.transform='scaleX('+flight.gasFraction+')'
    const target=game.refills.nearest
    $('refillGuide').hidden=percent>25||!target
    if(percent<=25&&target){
      const offset=flight.offset.subVectors(target,flight.pos)
      const turn=Math.atan2(offset.dot(flight.right),offset.dot(flight.forward))
      $('bearing').style.transform='rotate('+turn+'rad)'
      $('distance').textContent='Refill · '+Math.round(offset.length())+' m'
    }
  }
  function showDefeat(){
    $('inflight').classList.toggle('captured',combat.defeated)
    if($('down').hidden===!combat.over)return
    $('down').hidden=!combat.over
    if(!intro)$('start').querySelector('span').textContent=combat.defeated?'Restart route':'Resume flight'
  }
  function locationLabel(){
    $('districtName').textContent=outer?'Bellwater':settings.heights?'Kestrel Heights':'Kestrel District'
  }
  function labels(){
    showCurve()
    $('flow').setAttribute('aria-pressed',String(settings.flow))
    $('classic').setAttribute('aria-pressed',String(!settings.flow))
    $('graphics').value=settings.graphics
    $('district').value=settings.heights?'heights':'original'
    locationLabel()
    $('mode').textContent=settings.flow?'Flow':'Classic'
    $('routeKeys').hidden=!settings.heights
    $('avenueKey').hidden=settings.heights
    $('titans').setAttribute('aria-pressed',String(settings.titans))
    $('titans').textContent=settings.titans?'Titans on':'Titans off'
    $('cutHint').hidden=!settings.titans
    showDefeat()
  }
  function setModel(enabled){
    settings.flow=enabled
    flight.flow.reset()
    labels()
    save()
    if(playing)notice((enabled?'Flow':'Classic')+' movement')
  }
  function restart(i){
    route=i
    combat.reset()
    showDefeat()
    flight.reset(routes[i].start)
    outer=i>=innerRoutes.length
    locationLabel()
    game.refills.reset()
    game.resetCamera(flight)
    accumulator=0
    dirty=true
    const hint=i===1&&settings.titans?'Bastion guards the square beyond the bridges.':routes[i].hint
    if(playing)notice(routes[i].name+' · '+hint)
  }
  function district(heights){
    if(heights!==settings.heights){
      settings.heights=heights
      flight.world=game.selectDistrict(heights)
      restart(0)
    }
    labels()
    save()
  }
  $('flow').onclick=()=>setModel(true)
  $('classic').onclick=()=>setModel(false)
  $('titans').onclick=()=>{
    settings.titans=!settings.titans
    if(combat.dash)flight.endDash()
    combat.reset()
    dirty=true
    labels()
    save()
  }
  for(const choice of document.getElementsByName('curve')){
    choice.onchange=()=>{
      settings[curveKey(settings)]=choice.value
      showCurve()
      save()
    }
  }
  function graphics(name){
    settings.graphics=name
    showDistortion()
    game.setQuality(name)
    dirty=true
    save()
  }
  $('graphics').onchange=()=>graphics($('graphics').value)
  $('district').onchange=()=>district($('district').value==='heights')
  labels()
  function toggleSound(){
    settings.sound=!settings.sound
    save()
    soundIcon()
    if(playing)notice(settings.sound?'Sound on':'Sound off')
  }
  function fullscreen(){
    const el=document.documentElement
    const request=el.requestFullscreen||el.webkitRequestFullscreen
    const exit=document.exitFullscreen||document.webkitExitFullscreen
    if(document.fullscreenElement||document.webkitFullscreenElement)exit?.call(document)
    else request?.call(el)?.catch(()=>{})
  }
  function panel(id){
    $('controls').hidden=id!=='controls'
    $('settings').hidden=id!=='settings'
    $('panel').showModal()
  }
  $('guide').onclick=()=>panel('controls')
  $('tune').onclick=()=>panel('settings')
  $('close').onclick=()=>$('panel').close()
  $('panel').onclick=e=>{
    const r=$('panel').getBoundingClientRect()
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)$('panel').close()
  }
  $('sound').onclick=toggleSound
  $('defaults').onclick=()=>{
    graphics(defaults.graphics)
    district(defaults.heights)
    Object.assign(settings,defaults)
    dirty=true
    setModel(defaults.flow)
    options()
  }
  $('full').onclick=fullscreen
  if(!document.documentElement.requestFullscreen&&!document.documentElement.webkitRequestFullscreen)$('full').hidden=true

  function enter(fallback){
    if(playing)return
    if(combat.defeated)restart(route)
    waiting=false
    playing=true
    intro=false
    freeCursor=fallback
    prev=performance.now()
    $('menu').hidden=true
    $('inflight').hidden=false
    document.body.className='flying'
    if(fallback){
      document.body.style.cursor=settings.reticles?'crosshair':'none'
      notice('Mouse capture unavailable. Move to the screen edges to turn. Esc pauses.')
    }
  }
  function pause(){
    waiting=false
    if(!playing)return
    playing=false
    locked=false
    freeCursor=false
    flight.keys.clear()
    flight.jump=0
    combat.queued=false
    if(document.pointerLockElement===canvas)document.exitPointerLock()
    $('menu').hidden=false
    $('inflight').hidden=true
    $('start').querySelector('span').textContent=combat.defeated?'Restart route':'Resume flight'
    $('notice').style.opacity=0
    document.body.className='paused'
    document.body.style.cursor=''
    hud.ctx.clearRect(0,0,innerWidth,innerHeight)
    sound.update(flight,false)
  }
  function fallback(){
    if(waiting)enter(true)
  }
  function launch(){
    if(playing||waiting||$('panel').open)return
    waiting=true
    try{sound.wake()}catch{sound.ctx=null}
    if(!canvas.requestPointerLock){fallback();return}
    try{
      const result=canvas.requestPointerLock()
      if(result?.catch)result.catch(fallback)
    }catch{fallback()}
  }
  $('start').onclick=launch
  document.addEventListener('pointerlockchange',()=>{
    if(document.pointerLockElement===canvas){
      if(!waiting&&!playing){document.exitPointerLock();return}
      locked=true
      enter(false)
    }else if(locked)pause()
  })
  document.addEventListener('pointerlockerror',fallback)
  window.addEventListener('blur',pause)
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()})
  document.addEventListener('contextmenu',e=>{if(playing)e.preventDefault()})
  let cursorX=0,cursorY=0
  document.addEventListener('mousemove',e=>{
    if(!playing||combat.defeated)return
    cursorX=e.clientX/innerWidth*2-1
    cursorY=e.clientY/innerHeight*2-1
    if(!locked)return
    const scale=.00213*settings.sensitivity
    flight.yaw-=e.movementX*scale
    flight.pitch=clamp(flight.pitch-e.movementY*scale,-1.24,1.23)
  })
  document.addEventListener('mousedown',e=>{
    if(!playing||combat.defeated)return
    e.preventDefault()
    flight.keys.add('Mouse'+e.button)
  })
  document.addEventListener('mouseup',e=>flight.keys.delete('Mouse'+e.button))
  document.addEventListener('keydown',e=>{
    if(e.metaKey||$('panel').open)return
    if(e.altKey){
      if(!e.repeat&&e.code==='Enter'){e.preventDefault();fullscreen()}
      return
    }
    if(!e.repeat&&e.code==='KeyM'){toggleSound();return}
    if(!playing){
      if(!e.repeat&&e.code==='Enter'&&!document.activeElement.matches('button,select,input'))launch()
      return
    }
    if(e.code==='Escape'){pause();return}
    if(['Tab','Space','ControlLeft','ControlRight','KeyF'].includes(e.code))e.preventDefault()
    if(e.repeat)return
    if(e.code==='KeyR'){restart(route);return}
    if(/^Digit[1-6]$/.test(e.code)){
      const i=Number(e.code[5])-1
      if(settings.heights||i===0||i>=innerRoutes.length)restart(i)
      return
    }
    if(combat.defeated)return
    if(e.code==='KeyH'&&!e.ctrlKey){
      settings.reticles=!settings.reticles
      showReticles()
      if(freeCursor)document.body.style.cursor=settings.reticles?'crosshair':'none'
      save()
      return
    }
    if(e.code==='KeyF'){combat.pressSlash(flight);return}
    if(e.code==='KeyB'){setModel(!settings.flow);return}
    if(!flight.gas&&['ShiftLeft','ShiftRight','KeyC','ControlLeft','ControlRight'].includes(e.code))sound.event('empty')
    if(e.code==='Space')flight.jump=JUMP_BUFFER
    flight.keys.add(e.code)
  })
  document.addEventListener('keyup',e=>flight.keys.delete(e.code))

  const speed=$('speed').querySelector('strong')
  function frame(now){
    if(!dirty&&(combat.over||(!playing&&(!intro||now-prev<1000/31)))){
      requestAnimationFrame(frame)
      return
    }
    dirty=false
    if(playing&&!combat.defeated)game.sampleFrame(now-prev)
    let dt=Math.min(.066,Math.max(0,(now-prev)/1000))
    prev=now
    if(playing&&!combat.over){
      if(freeCursor&&!combat.defeated){
        const edge=n=>Math.sign(n)*clamp((Math.abs(n)-.085)/.915)**1.32
        flight.yaw-=edge(cursorX)*dt*3.44*settings.sensitivity
        flight.pitch=clamp(flight.pitch-edge(cursorY)*dt*2.4*settings.sensitivity,-1.24,1.23)
      }
      accumulator+=dt
      dt=0
      // Keep sampling at 120 Hz in real time. Shorter simulation steps keep
      // the camera, physics and particles smooth even at the slowest point.
      while(accumulator>=step&&!combat.over){
        accumulator-=step
        dt+=tick(flight,game.refills,step)
      }
      gameTime+=dt
      showDefeat()
      if(!combat.defeated){
        showGas()
        // Use both faces of the wall so turning in the arch won't
        // repeatedly announce a crossing. Keep the current run intact.
        if(outer?flight.pos.z>-LIMIT:flight.pos.z<gate.exit){
          outer=!outer
          locationLabel()
          notice(outer?'Bellwater · Foundry west · Docks east':$('districtName').textContent)
        }
      }
      sound.update(flight,!combat.over,game.refills.nearest)
    }
    const animate=(playing||intro)&&!combat.defeated
    if(animate)animationTime+=dt
    game.paint(flight,animationTime,animate?dt:0,intro)
    if(playing&&combat.defeated)hud.capture(combat.capture,settings.motion)
    else if(playing){
      hud.draw(flight,game.cam,game.pilot,gameTime,dt,combat)
      const value=Math.round(flight.velocity.length()*3.6)
      if(speed.textContent!==String(value))speed.textContent=value
      $('hints').style.opacity=gameTime<10?'1':'0'
    }
    requestAnimationFrame(frame)
  }
  frame(performance.now())
  $('loading').hidden=true
  $('menu').hidden=false
}
try{init()}catch(error){
  console.error(error)
  $('loading').textContent='Unable to load the 3D scene. Open in a desktop browser with WebGL 2 enabled.'
}

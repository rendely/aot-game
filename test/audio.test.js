import {test} from 'node:test'
import assert from 'node:assert/strict'
import {AudioEngine} from '../src/audio.js'
import {v} from '../src/math.js'

// Record Web Audio automation without a browser or playback device.
class Context {
  currentTime=0
  sampleRate=8000
  sources=[]
  resume(){return Promise.resolve()}
  createBuffer(_,length,rate){
    return {duration:length/rate,getChannelData:()=>new Float32Array(length)}
  }
  param(){
    return {
      setTargetAtTime(value,time,span){
        assert.ok(Number.isFinite(value)&&Number.isFinite(time)&&span>0)
        this.value=value
      },
      setValueAtTime(value,time){assert.ok(Number.isFinite(value)&&time>=0)},
      linearRampToValueAtTime(value,time){this.setValueAtTime(value,time)},
      exponentialRampToValueAtTime(value,time){assert.ok(value>0);this.setValueAtTime(value,time)}
    }
  }
  node(){return {connect(to){this.to=to;return to}}}
  createGain(){return {...this.node(),gain:this.param()}}
  createBiquadFilter(){return {...this.node(),frequency:this.param(),Q:{}}}
  createStereoPanner(){return {...this.node(),pan:this.param()}}
  createOscillator(){
    const node={...this.node(),frequency:this.param(),
      start(time=0,offset=0){
        assert.ok(time>=0&&offset>=0&&(!this.buffer||offset<this.buffer.duration))
        this.startTime=time
      },
      stop(time){assert.ok(time>this.startTime);this.stopTime=time}
    }
    this.sources.push(node)
    return node
  }
  createBufferSource(){return this.createOscillator()}
}

function setup(){
  const settings={sound:true,titans:true}
  const f={settings,pos:v(),right:v(1,0,0),velocity:v(),combat:{timeScale:1,titans:[]}}
  const audio=new AudioEngine(settings)
  globalThis.window={AudioContext:Context}
  try{audio.wake();audio.wake()}finally{delete globalThis.window}
  return {f,audio,c:audio.ctx}
}

test('breeze grows with height, the mix ducks on strikes and captures, mute and pause silence all layers',()=>{
  const {audio,f,c}=setup()
  assert.equal(c.sources.filter(s=>s.loop).length,3)
  audio.update(f,true)
  const breeze=audio.gusts[0],quiet=breeze.gain.gain.value
  assert.ok(quiet>0)
  f.pos.y=48
  audio.update(f,true)
  assert.ok(breeze.gain.gain.value>quiet)
  f.combat.timeScale=.22
  audio.update(f,true)
  assert.equal(audio.ambient.gain.value,.22)
  f.combat.defeated=true
  audio.update(f,true)
  assert.ok(audio.ambient.gain.value<.1)
  c.currentTime=120
  audio.update(f,false)
  assert.equal(audio.out.gain.value,0)
  f.combat.defeated=false
  f.combat.timeScale=1
  f.settings.sound=false
  audio.update(f,true)
  assert.equal(audio.out.gain.value,0)
  assert.equal(c.sources.length,3)
  f.settings.sound=true
  audio.update(f,true)
  assert.ok(audio.out.gain.value>0)
  assert.equal(c.sources.length,3+3+10)
  audio.update(f,true)
  assert.equal(c.sources.length,3+3+10)
  for(const key of ['fling','throw','crush','snap'])audio.event(key)
  assert.ok(c.sources.filter(s=>!s.loop).every(s=>s.stopTime>s.startTime))
})

test('footsteps follow alternating planted feet, pan toward the Titan and fall off with distance',()=>{
  const {audio,f}=setup()
  const t={pos:v(12,0,0),stride:0,hp:1,speed:14,run:18}
  f.combat.titans=[t]
  const sounds=[]
  audio.event=(...args)=>sounds.push(args)
  audio.update(f,true)
  t.stride=Math.PI/2
  audio.update(f,true)
  audio.update(f,true)
  assert.equal(sounds.length,1)
  assert.equal(sounds[0][0],'step')
  assert.equal(sounds[0][1],1)
  t.pos.x=-48
  t.stride+=Math.PI
  audio.update(f,true)
  assert.equal(sounds[1][1],-1)
  assert.ok(sounds[1][2]<sounds[0][2])
  t.hp=0
  t.stride+=Math.PI
  audio.update(f,true)
  t.hp=1
  f.settings.titans=false
  t.stride+=Math.PI
  audio.update(f,true)
  assert.equal(sounds.length,2)
})

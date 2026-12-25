import {test} from 'node:test'
import assert from 'node:assert/strict'
import {AudioEngine} from '../src/audio.js'
import {v} from '../src/math.js'
import {World} from '../src/world.js'
import {Mixer} from '../src/audio/mixer.js'
import {cues} from '../src/audio/cues.js'
import {syncOffset} from '../src/audio/bank.js'
import {locate} from '../src/audio/space.js'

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
  createDelay(){return {...this.node(),delayTime:this.param()}}
  createBufferSource(){
    const src=this.createOscillator()
    src.playbackRate=this.param()
    const start=src.start
    src.start=function(time,offset,duration){
      start.call(this,time,offset)
      this.offset=offset
      if(duration)assert.ok(duration>0&&offset+duration<=this.buffer.duration)
    }
    return src
  }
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

function sampled(){
  const {f,audio,c}=setup()
  f.world=new World()
  f.forward=v(0,0,-1)
  f.gasFraction=1
  const t={pos:v(20,0,0),height:15,speed:10,run:16,hp:1,stride:0}
  f.combat.titans.push(t)
  const buffer={duration:88.785}
  const bank=Object.fromEntries(Object.entries(cues).map(([name,[offset,duration]])=>[name,{buffer,offset,duration}]))
  const mix=audio.mix=new Mixer(c,audio.out,audio.ambient,bank)
  mix.score({pursuit:{buffer:{duration:48.24},offset:.14,duration:48}})
  audio.update(f,true)
  return {f,audio,c,t,mix}
}

test('MP3 sync compensates for decoder padding without playing the pulse',()=>{
  const samples=new Float32Array(8000)
  samples[1920+1105]=.67
  const buffer={getChannelData:()=>samples,sampleRate:48000}
  assert.ok(Math.abs(syncOffset(buffer)-1105/48000)<1e-6)
  samples.fill(0)
  assert.throws(()=>syncOffset(buffer),/sync/)
  let end=.12
  for(const [start,duration] of Object.values(cues)){
    assert.ok(start>end&&duration>0)
    end=start+duration
  }
})

test('music layers share a downbeat and respond to pursuit, proximity, hits and the music slider',()=>{
  const {audio,f,t,mix,c}=sampled()
  const {drums,pursuit}=mix.loops
  assert.equal(drums.src.startTime,pursuit.src.startTime)
  assert.ok(Math.abs(drums.src.loopEnd-drums.src.loopStart-16)<1e-6)
  assert.equal(pursuit.amp.gain.value,0)
  t.chasing=true
  t.pos.x=72
  audio.update(f,true)
  assert.ok(pursuit.amp.gain.value>0)
  assert.equal(drums.amp.gain.value,0)
  t.pos.x=9
  audio.update(f,true)
  assert.ok(drums.amp.gain.value>0)
  audio.event('strike',1,2)
  audio.update(f,true)
  assert.ok(mix.bed.gain.value<.5)
  c.currentTime=.5
  f.settings.music=0
  audio.update(f,true)
  assert.equal(mix.bed.gain.value,1)
  assert.equal(mix.music.gain.value,0)
  assert.ok(audio.out.gain.value>0)
  t.boss=true
  audio.event('fall',0,1,t)
  audio.update(f,true)
  assert.ok(mix.bed.gain.value<.05)
  c.currentTime=1
  f.combat.titans=[]
  audio.update(f,true)
  assert.equal(mix.voices.size,0)
  assert.equal(mix.bed.gain.value,1)
})

test('building cover attenuates and filters the same source, nearby walls raise reflections',()=>{
  const {f,mix}=sampled()
  const point=v(18,1.5,0)
  const open=locate(f,point,0,82)
  assert.equal(open.pan,1)
  const dry=mix.room.output.gain.value
  f.world.add(6,0,4,8,12)
  const blocked=locate(f,point,0,82)
  assert.ok(blocked.level<open.level&&blocked.cutoff<open.cutoff&&blocked.send>open.send)
  mix.room.update(f,.3)
  assert.ok(mix.room.output.gain.value>dry)
  f.right.negate()
  assert.equal(locate(f,point,0,82).pan,-1)
  assert.equal(locate(f,point,0,10).level,0)
})

test('sample variations avoid immediate repeats and leave room for player actions',()=>{
  const {audio,mix,t,c,f}=sampled()
  let last
  for(let i=0;i<30;i++){
    const next=mix.vary('hook')
    assert.notEqual(next,last)
    last=next
  }
  for(let i=0;i<20;i++)audio.event('step',1,1,t)
  assert.equal(mix.voices.size,24)
  audio.event('strike',0,1)
  assert.equal(mix.voices.size,28)
  for(let i=0;i<20;i++)audio.event('hook',1)
  assert.equal(mix.voices.size,32)
  c.currentTime=.25
  f.settings.sound=false
  audio.update(f,true)
  assert.equal(mix.voices.size,0)
  assert.equal(audio.out.gain.value,0)
})

test('low gas guides the player to supplies and jet, wind and reels follow flight state',()=>{
  const {audio,mix,f,c}=sampled()
  const {wind,jet,motor}=mix.loops
  const slow=wind.src.playbackRate.value
  f.velocity.z=48
  f.boosting=true
  f.pull=v(100)
  f.gasFraction=.22
  const supply=v(12,1,0)
  audio.update(f,true,supply)
  audio.update(f,true,supply)
  assert.equal(mix.voices.size,1)
  assert.ok(jet.amp.gain.value>0&&motor.amp.gain.value>0&&wind.src.playbackRate.value>slow)
  f.boosting=false
  f.gasFraction=1
  c.currentTime=.25
  audio.update(f,true,supply)
  assert.equal(jet.amp.gain.value,0)
  audio.update(f,false)
  assert.equal(mix.voices.size,0)
})

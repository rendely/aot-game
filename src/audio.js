import {clamp} from './math.js'
import {loadBanks} from './audio/bank.js'
import {Mixer} from './audio/mixer.js'

// The synthesis layer also covers the first frames while the MP3s decode.
export class AudioEngine {
  steps=new WeakMap()
  constructor(settings){this.settings=settings}
  wake(){
    const Context=window.AudioContext||window.webkitAudioContext
    if(!Context)return
    if(!this.ctx){
      const c=this.ctx=new Context()
      this.out=c.createGain()
      this.out.gain.value=0
      if(c.createDynamicsCompressor){
        const limiter=c.createDynamicsCompressor()
        limiter.threshold.value=-6
        limiter.knee.value=4
        limiter.ratio.value=12
        limiter.attack.value=.003
        limiter.release.value=.17
        this.out.connect(limiter).connect(c.destination)
      }else this.out.connect(c.destination)
      this.buffer=c.createBuffer(1,c.sampleRate*6,c.sampleRate)
      const data=this.buffer.getChannelData(0)
      for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1
      this.wind=c.createBiquadFilter()
      this.wind.type='lowpass'
      this.wind.frequency.value=400
      this.windGain=c.createGain()
      this.windGain.gain.value=0
      this.wind.connect(this.windGain).connect(this.out)
      const drone=c.createBufferSource()
      drone.buffer=this.buffer
      drone.loop=true
      drone.connect(this.wind)
      drone.start()
      this.reel=c.createBiquadFilter()
      this.reel.type='bandpass'
      this.reel.Q.value=7
      this.reelGain=c.createGain()
      this.reelGain.gain.value=0
      drone.connect(this.reel).connect(this.reelGain).connect(this.out)
      this.ambient=c.createGain()
      this.ambient.connect(this.out)
      this.birdsAt=c.currentTime+1.35
      this.bellAt=c.currentTime+4.8
      // Offset the two sides of the breeze so it has width even at rest.
      this.gusts=[-1,1].map(side=>{
        const src=c.createBufferSource(),filter=c.createBiquadFilter(),gain=c.createGain()
        src.buffer=this.buffer
        src.loop=true
        filter.type='bandpass'
        filter.Q.value=1.6
        gain.gain.value=0
        src.connect(filter).connect(gain)
        if(c.createStereoPanner){
          const pan=c.createStereoPanner()
          pan.pan.value=side*.74
          gain.connect(pan).connect(this.ambient)
        }else gain.connect(this.ambient)
        src.start(0,side<0?1.2:3.8)
        return {filter,gain,side}
      })
      const banks=loadBanks(c)
      if(banks){
        const score=banks.score.catch(err=>console.warn('Score unavailable',err))
        this.ready=banks.effects.then(async bank=>{
          this.mix=new Mixer(c,this.out,this.ambient,bank)
          const music=await score
          if(music)this.mix.score(music)
        }).catch(err=>console.warn('Using synthesized effects',err))
      }
    }
    this.ctx.resume().catch(()=>{})
  }
  update(f,playing,supply){
    const c=this.ctx
    if(!c)return
    const flow=f.settings.flow
    const x=clamp(f.velocity.length()/50,0,flow?1.32:1)
    const load=flow?f.flow.tension:0
    this.reel.frequency.setTargetAtTime(320+load*1070+x*320,c.currentTime,.055)
    this.out.gain.setTargetAtTime(playing&&this.settings.sound?.48:0,c.currentTime,.035)
    const rate=f.combat?.timeScale??1
    const duck=this.mix?.update(f,playing&&this.settings.sound,supply,x,load,rate)??1
    this.reelGain.gain.setTargetAtTime(load*(this.mix ? .032 : .22)*duck,c.currentTime,.04)
    this.wind.frequency.setTargetAtTime((320+1030*x+(f.boosting?690:0))*rate,c.currentTime,.065)
    this.windGain.gain.setTargetAtTime((.075+.45*x*x+(f.boosting?.135:0))*(this.mix ? .21 : 1)*duck,c.currentTime,duck<1?.025:.12)
    this.ambient.gain.setTargetAtTime(f.combat?.defeated?.08:rate*(1-.36*x)*duck,c.currentTime,duck<1?.02:.09)
    if(playing&&this.settings.sound&&!f.combat?.defeated)this.district(f,rate)
  }
  district(f,rate){
    const now=this.ctx.currentTime,high=clamp(f.pos.y/34)
    for(const {filter,gain,side} of this.gusts){
      const gust=.5+.32*Math.sin(.61*now+side)+.18*Math.sin(1.32*now-.7*side)
      filter.frequency.setTargetAtTime(330+430*gust+290*high,now,.34)
      gain.gain.setTargetAtTime(.058+.068*gust+.04*high,now,.28)
    }
    // Schedule from the current audio clock, never queue a backlog on pause.
    if(rate===1&&now>=this.birdsAt){
      this.event('birds',Math.random()*2-1,.91+.18*Math.random())
      this.birdsAt=now+6+9*Math.random()
    }
    if(rate===1&&now>=this.bellAt){
      this.event('bell',-.65,.82+.18*Math.random())
      this.bellAt=now+21+15*Math.random()
    }
    if(!f.settings.titans)return
    for(const t of f.combat.titans){
      const phase=Math.floor(t.stride/Math.PI+.5)
      const last=this.steps.get(t)
      this.steps.set(t,phase)
      if(last===undefined||phase===last||!t.hp||t.speed<.4)continue
      const distance=f.pos.distanceTo(t.pos)
      const volume=clamp(1-distance/(t.boss?145:82))**1.4*(t.boss?1.3:.45+.55*clamp(t.speed/t.run))
      if(volume<.04)continue
      const pan=((t.pos.x-f.pos.x)*f.right.x+(t.pos.z-f.pos.z)*f.right.z)/Math.max(distance,1)
      this.event('step',pan,volume,t)
    }
  }
  event(key,side=0,power=1,target){
    const c=this.ctx
    if(!c||!this.settings.sound)return
    if(this.mix?.event(key,side,power,target))return
    const bus=key==='birds'||key==='bell'||key==='step'?this.ambient:this.out
    const play=(kind,a,b,duration,vol,delay=0,{attack=.009,body=0,pan=side*.55,endPan=pan}={})=>{
      const start=c.currentTime+delay,end=start+duration
      const noise=kind==='noise',amp=c.createGain()
      const src=noise?c.createBufferSource():c.createOscillator()
      const filter=noise?c.createBiquadFilter():src
      if(noise){
        src.buffer=this.buffer
        filter.type='bandpass'
        src.connect(filter)
      }else src.type=kind
      filter.frequency.setValueAtTime(a,start)
      filter.frequency.exponentialRampToValueAtTime(b,end)
      filter.connect(amp)
      if((pan||endPan)&&c.createStereoPanner){
        const stereo=c.createStereoPanner()
        stereo.pan.setValueAtTime(pan,start)
        stereo.pan.linearRampToValueAtTime(endPan,end)
        amp.connect(stereo).connect(bus)
      }else amp.connect(bus)
      amp.gain.setValueAtTime(.0001,start)
      amp.gain.exponentialRampToValueAtTime(vol,start+attack)
      if(body)amp.gain.exponentialRampToValueAtTime(vol*.35,start+body*duration)
      amp.gain.exponentialRampToValueAtTime(.0001,end)
      // Offset each noise layer so the two jets and the impact transients
      // don't replay the same samples in phase.
      if(noise)src.start(start,Math.random()*(this.buffer.duration-duration-.03))
      else src.start(start)
      src.stop(end+.02)
    }
    if(key==='birds'){
      const call={attack:.026,body:.61,pan:side*.83}
      play('sine',1770*power,2560*power,.14,.027,0,call)
      play('sine',2450*power,1840*power,.105,.022,.12,call)
      play('sine',1860*power,2260*power,.13,.018,.34,call)
    }else if(key==='bell'){
      // Uneven partials and a softer reflection from across the street.
      for(const [pitch,level,decay] of [[196,.053,4.9],[392,.044,4],[468,.016,2.9],[798,.012,1.9],[1081,.009,1.2]]){
        play('sine',pitch*1.002,pitch,decay,level*power,0,{attack:.033,body:.34})
        play('sine',pitch*.998,pitch,decay*.82,level*.31*power,.26,{pan:-side*.7,attack:.1,body:.42})
      }
    }else if(key==='step'){
      play('sine',91,37,.46,.32*power,0,{body:.29})
      play('noise',330,97,.56,.49*power,0,{body:.36})
      play('noise',750,145,.25,.25*power,.06)
    }else if(key==='dash'){
      const span=Math.max(.1,power)
      play('sine',160,52,.18,.36,0,{attack:.003,body:.28})
      for(const s of [-1,1]){
        play('noise',5300,460,.27,.46,0,{pan:s*.33,endPan:s*.92,body:.36})
        play('noise',340,2950,span,.39,.013,{pan:s*.67,endPan:0,body:.88})
      }
      play('triangle',115,385,span,.058,0,{body:.89})
    }else if(key==='slash'){
      // Match the travel of the horizontal, backhand and rising cuts.
      const sweep=power===1?-1:1
      const pass={pan:-sweep*.62,endPan:sweep*.85,attack:.025,body:.55}
      play('noise',470+power*125,4800,.19,.63,0,pass)
      play('noise',7800,900+power*450,.21,.43,.038,pass)
      play('triangle',680+power*210,105,.15,.115,.016,pass)
    }else if(key==='strike'){
      // Crack first, then a low hit under the ring and its quieter reflection.
      const pitch=[1318,1568,1760][power]
      play('noise',7900,610,.12,.87,0,{attack:.002,body:.27})
      play('noise',1300,130,.34,.72,.011,{attack:.004,body:.38})
      play('sine',195,42,.29,.62,.007,{pan:0,attack:.004,body:.39})
      play('triangle',125,49,.38,.25,.027,{pan:0,body:.33})
      play('sine',pitch*1.012,pitch,.83,.116,0,{attack:.002,body:.4})
      play('sine',pitch*2.411,pitch*2.4,.52,.069,.005,{pan:-side*.4,body:.38})
      play('sine',pitch*1.573,pitch*1.566,.74,.06,.008,{pan:side*.4,body:.42})
      play('sine',pitch*1.006,pitch*.998,.91,.064,.09,{pan:-side*.68,body:.41})
      play('noise',5900,570,.48,.31,.065,{pan:-side*.68,body:.34})
    }else if(key==='refill'){
      play('noise',2800,650,.25,.23)
      play('sine',660,660,.2,.2)
      play('sine',990,990,.34,.18,.09)
    }else if(key==='warning'){
      play('sawtooth',84,55,.46,.16)
      play('noise',310,660,.52,.61)
    }else if(key==='grab'||key==='bite'){
      play('noise',1120,143,.44,.69)
      play('triangle',key==='grab'?90:190,48,.36,.51)
    }else if(key==='fling'){
      play('noise',490,3050,.46,.66,0,{pan:side*.5,endPan:-side*.75,body:.68})
    }else if(key==='throw'){
      play('sine',155,35,.55,.69,0,{attack:.003,body:.38})
      play('noise',1550,110,.51,.87,0,{body:.41})
      play('noise',4100,600,.32,.3,.08)
    }else if(key==='crush'||key==='snap'){
      play('noise',key==='snap'?5200:2100,270,.18,.83,0,{attack:.002,body:.39})
      play('triangle',key==='snap'?242:122,46,.31,.38,.015)
      play('sine',99,34,.52,.61,0,{body:.32})
      if(key==='crush')play('noise',1680,155,.26,.56,.076)
    }else if(key==='fall'){
      play('sine',88,32,1.14,.63,.13)
      play('noise',620,110,1.32,.89,.29)
    }else if(key==='thud'){
      play('sine',105,29,.52,.75)
      play('noise',320,70,.82,.9)
    }else if(key==='hook'){
      play('triangle',408,78,.124,.31)
      play('noise',7400,1050,.27,.6)
      play('sine',1430+side*76,970,.16,.106,.051)
      play('noise',3200,4900,.105,.26,.064)
    }else if(key==='catch'){
      play('noise',3700,560,.09,.35)
      play('triangle',212,97,.095,.17)
    }else if(key==='release'){
      play('noise',2360,6800,.204,.25)
      play('triangle',460,180,.097,.137)
    }else if(key==='boost'){
      play('noise',940,244,.64,.86)
      play('noise',6600,950,.5,.44)
    }else if(key==='slide'){
      play('noise',1850,380,.32,.48)
    }else if(key==='land'){
      play('sine',132,45,.215,.41)
      play('noise',1700,300,.205,.27)
    }else if(key==='jump'){
      play('sine',164,46,.16,.14+.23*power)
      if(power>0){
        play('noise',540,3600,.32,.63*power)
        play('noise',2700,740,.43,.31*power,.06)
      }
    }
  }
}

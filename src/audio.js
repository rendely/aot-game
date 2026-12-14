import {clamp} from './math.js'

// All sound is generated locally. Only initialize after the launch gesture.
export class AudioEngine {
  constructor(settings){this.settings=settings}
  wake(){
    const Context=window.AudioContext||window.webkitAudioContext
    if(!Context)return
    if(!this.ctx){
      const c=this.ctx=new Context()
      this.out=c.createGain()
      this.out.gain.value=0
      this.out.connect(c.destination)
      this.buffer=c.createBuffer(1,c.sampleRate*2,c.sampleRate)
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
    }
    this.ctx.resume().catch(()=>{})
  }
  update(f,playing){
    const c=this.ctx
    if(!c)return
    const flow=f.settings.flow
    const x=clamp(f.velocity.length()/50,0,flow?1.32:1)
    const load=flow?f.flow.tension:0
    this.reel.frequency.setTargetAtTime(320+load*1070+x*320,c.currentTime,.055)
    this.reelGain.gain.setTargetAtTime(load*.22,c.currentTime,.04)
    this.out.gain.setTargetAtTime(playing&&this.settings.sound?.48:0,c.currentTime,.035)
    this.wind.frequency.setTargetAtTime(320+1030*x+(f.boosting?690:0),c.currentTime,.09)
    this.windGain.gain.setTargetAtTime(.042+.45*x*x+(f.boosting?.135:0),c.currentTime,.12)
  }
  event(key,side=0,power=1){
    const c=this.ctx
    if(!c||!this.settings.sound)return
    const play=(kind,a,b,duration,vol,delay=0)=>{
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
      if(side&&c.createStereoPanner){
        const pan=c.createStereoPanner()
        pan.pan.value=side*.55
        amp.connect(pan).connect(this.out)
      }else amp.connect(this.out)
      amp.gain.setValueAtTime(.0001,start)
      amp.gain.exponentialRampToValueAtTime(vol,start+.009)
      amp.gain.exponentialRampToValueAtTime(.0001,end)
      src.start(start);src.stop(end+.02)
    }
    if(key==='hook'){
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

import {clamp,v} from '../math.js'
import {gain,loop} from './bank.js'
import {locate,Reflections} from './space.js'

const bells=[v(33.25,46,8.5),v(0,83,-575)]
const trim={empty:.029,iron:.016,stake:.013,swipe1:.031,swipe2:.02,crush:.095,rip:.06,inhale:.191}
const quiet={strike:.34,warning:.46,grab:.6,bite:.6,crush:.65,snap:.65,refill:.18}
const variations={
  hook:['bolt','launch','lock'],catch:['iron','stake','lock'],release:['latch','bolt','empty'],
  slash:['swipe1','swipe2','swipe3'],strike:['cut','rip','crack'],step:['skid','boot','slam']
}

export class Mixer {
  voices=new Set()
  last={}
  loops={}
  duckUntil=0
  hushUntil=0
  vocalAt=0
  crowdAt=0
  supplyAt=0
  nextPan=0
  constructor(ctx,out,ambient,bank){
    this.ctx=ctx
    this.out=out
    this.ambient=ambient
    this.bank=bank
    this.room=new Reflections(ctx,out)
    this.bed=gain(ctx,out,1)
    this.music=gain(ctx,this.bed,1)
    this.local=gain(ctx,out,1)
    this.local.connect(gain(ctx,this.room.input,.22))
    for(const name of ['jet','ratchet','motor','wind','square']){
      this.loops[name]=loop(ctx,bank[name],name==='square'?ambient:this.bed,ctx.currentTime)
    }
    this.vocalAt=ctx.currentTime+1.2
  }
  score(bank){
    // Start on the same sample. Every three drum cycles is one orchestral
    // phrase. Only the gains change, even in slow motion.
    const start=this.ctx.currentTime+.06
    this.loops.pursuit=loop(this.ctx,bank.pursuit,this.music,start)
    this.loops.drums=loop(this.ctx,this.bank.drums,this.music,start)
  }
  vary(key){
    const list=variations[key]
    const i=this.last[key]??-1
    let j=Math.floor(Math.random()*(list.length-(i>=0?1:0)))
    if(i>=0&&j>=i)j++
    this.last[key]=j
    return list[j]
  }
  // A positional emitter shares one filter, pan and reverb send across its
  // layers. Short transients can use the position at the moment of contact.
  emitter(pos,height,range,bus=this.ambient){
    const c=this.ctx,filter=c.createBiquadFilter(),pan=c.createStereoPanner()
    filter.Q.value=-3
    const dry=gain(c,bus),wet=gain(c,this.room.input)
    filter.connect(pan).connect(dry)
    pan.connect(wet)
    const update=(initial=false)=>{
      const loc=locate(this.f,pos,height,range)
      const t=c.currentTime
      if(initial){
        pan.pan.value=loc.pan
        filter.frequency.value=loc.cutoff
        dry.gain.value=loc.level
        wet.gain.value=loc.level*loc.send
        return
      }
      pan.pan.setTargetAtTime(loc.pan,t,.027)
      filter.frequency.setTargetAtTime(loc.cutoff,t,.035)
      dry.gain.setTargetAtTime(loc.level,t,.015)
      wet.gain.setTargetAtTime(loc.level*loc.send,t,.03)
    }
    update(true)
    return {input:filter,update}
  }
  play(name,level,rate=1,pan=0,delay=0,emitter=null,endPan=pan){
    const spatial=!!emitter
    // Reserve the last eight voices for actions on the player's own rig.
    if(level<=0||this.voices.size>=(spatial?24:32))return
    const clip=this.bank[name],c=this.ctx
    const src=c.createBufferSource(),at=c.currentTime+delay
    src.buffer=clip.buffer
    src.playbackRate.value=rate*(.954+.092*Math.random())
    const bus=emitter?.input??this.local
    const volume=gain(c,bus,level*(.9+.18*Math.random()))
    if(pan||endPan){
      const stereo=c.createStereoPanner()
      stereo.pan.setValueAtTime(pan,at)
      if(endPan!==pan)stereo.pan.linearRampToValueAtTime(endPan,at+.18)
      src.connect(stereo).connect(volume)
    }else src.connect(volume)
    const skip=trim[name]??0
    const voice={src,emitter}
    this.voices.add(voice)
    src.onended=()=>this.voices.delete(voice)
    src.start(at,clip.offset+skip,clip.duration-skip)
  }
  reset(){
    const now=this.ctx.currentTime
    for(const {src} of this.voices)src.stop(now)
    this.voices.clear()
    this.vocalAt=now+1.2
    this.supplyAt=this.crowdAt=this.duckUntil=this.hushUntil=0
    for(const key of ['drums','pursuit'])this.loops[key]?.amp.gain.setTargetAtTime(0,now,.03)
  }
  event(key,side,power,target){
    const now=this.ctx.currentTime,pan=side*.57,f=this.f
    if(quiet[key])this.duckUntil=Math.max(this.duckUntil,now+quiet[key])
    const size=target?.boss ? .74 : 1
    switch(key){
      case 'hook':
        this.play(this.vary(key),.69,1.1,pan)
        this.play('puff',.34,1.32,pan,.012)
        break
      case 'catch':{
        const anchor=f&&target?.point?this.emitter(target.point.clone(),0,215,this.out):null
        this.play(target?.node?'cut':this.vary(key),.84,1,anchor?0:pan,0,anchor)
        this.play('latch',.34*power,1.24,pan,.02)
        break
      }
      case 'release':
        this.play(this.vary(key),.44,1.2,pan)
        this.play('zip',.33,clamp((f?.grappleSpeed??350)/280,.8,2.1),pan,.005,null,0)
        break
      case 'boost':
        this.play('blast',.79)
        this.play('hiss',.26,1.78,0,.015)
        break
      case 'empty':
        this.play('empty',.84,.9,pan)
        this.play('empty',.51,.73,pan,.11)
        break
      case 'refill':
        this.play('lock',.56,.87)
        this.play('hiss',.37,1.55,0,.027)
        return false // retain the confirmation tones
      case 'land':
        this.play('boot',.32+.56*power,1.26-.38*power)
        this.play('bolt',.28*power,1.12,.18,.035)
        break
      case 'slide':this.play('skid',.3+.52*power,1.65-.52*power);break
      case 'dash':
        this.play('blast',.6,.84)
        return false // procedural sweep stretches to the actual travel time
      case 'slash':{
        const dir=power===1?-1:1
        this.play(this.vary(key),.73,1.23,-.72*dir,0,null,.79*dir)
        this.play('ring',.18,1.4,.33*dir,.05)
        break
      }
      case 'strike':
        this.play(this.vary(key),1,.87,pan)
        this.play('stomp',.67,1.85)
        this.play('ring',.54,1+power*.12,-pan,.012)
        this.play(Math.random()<.5?'splash':'spray',.42,1.17,pan,.029)
        break
      case 'warning':this.play('inhale',1.1,1.47*size,pan);break
      case 'bite':case 'grab':
        this.play('slam',.85,.83)
        this.play('breath',.74,1.5)
        break
      case 'crush':case 'snap':
        this.play(key==='snap'?'crack':'crush',1,.78)
        this.play('stomp',.8,1.63)
        this.play('spray',.44,1.32,.15,.05)
        break
      case 'throw':this.play('slam',.83);this.play('stomp',1,1.3);break
      case 'bell':
        if(!f)return false
        this.play('bell',.32,power,0,0,this.emitter(bells[Number(f.pos.z<-275)],0,450))
        break
      case 'step':{
        if(!target||!f)return false
        const e=this.emitter(target.pos.clone(),.46,target.boss?145:82)
        const impact=target.boss?1.16:.55+.38*clamp(target.speed/target.run)
        this.play('stomp',impact,1.15*size,0,0,e)
        this.play(this.vary(key),.44*impact,.74*size,0,.026,e)
        break
      }
      case 'roar':case 'breath':case 'crowd':case 'fall':case 'thud':{
        if(!target||!f)return false
        const ground=key==='thud'||key==='crowd'
        if(key==='crowd'){
          if(now<this.crowdAt||f.pos.distanceTo(target.pos)>135)return true
          this.crowdAt=now+7
        }
        if(key==='fall'&&target.boss)this.hushUntil=now+1.35
        const e=this.emitter(target.pos,ground?1:target.height*.85,target.boss?210:140,
          key==='fall'||key==='thud'?this.out:this.ambient)
        if(key==='thud'){
          this.play('collapse',1.15,size,0,0,e)
          this.play('rubble',.67,.9*size,0,.14,e)
        }else if(key==='fall')this.play('groan',.78,size,0,.11,e)
        else this.play(key,key==='crowd'?.34:key==='breath'?.54:.7,size,0,0,e)
        break
      }
      default:return false
    }
    return true
  }
  update(f,playing,supply,x,load,rate){
    this.f=f
    const now=this.ctx.currentTime,combat=f.combat
    if(this.roster!==combat?.titans){
      if(this.roster)this.reset()
      this.roster=combat?.titans
    }
    if(!playing){
      if(this.voices.size)this.reset()
      return 1
    }
    this.room.update(f,now)
    if(now>=this.nextPan){
      this.nextPan=now+.08
      const emitters=new Set()
      for(const {emitter} of this.voices)if(emitter)emitters.add(emitter)
      for(const e of emitters)e.update()
    }
    const dead=combat?.defeated
    const duck=dead?0:now<this.hushUntil?.035:now<this.duckUntil?.34:1
    this.bed.gain.setTargetAtTime(duck*rate,now,duck<1?.018:.23)
    const {jet,ratchet,motor,wind,square,pursuit,drums}=this.loops
    const tension=f.settings.flow?load:clamp((f.pull?.length()??0)/135)
    const reeling=f.hooks?.some(h=>h.returning)
    const air=clamp(f.pos.y/45)
    wind.amp.gain.setTargetAtTime(.018+.18*x*x+.025*air,now,.12)
    wind.src.playbackRate.setTargetAtTime((.66+.51*x)*Math.sqrt(rate),now,.1)
    square.amp.gain.setTargetAtTime(.074*(1-.76*air),now,.25)
    jet.amp.gain.setTargetAtTime(f.boosting?.37:f.diving?.19:0,now,.045)
    jet.src.playbackRate.setTargetAtTime(.81+.36*x,now,.08)
    motor.amp.gain.setTargetAtTime(.15*tension,now,.05)
    motor.src.playbackRate.setTargetAtTime(.68+.7*tension+.3*x,now,.06)
    ratchet.amp.gain.setTargetAtTime(reeling?.21:.062*tension,now,.03)
    ratchet.src.playbackRate.setTargetAtTime(reeling?1.56:.82+.6*tension,now,.055)

    let nearest,closest=Infinity,danger=0
    if(!dead&&f.settings.titans&&combat)for(const t of combat.titans){
      if(!t.hp)continue
      const d=f.pos.distanceTo(t.pos)
      if(d<closest){closest=d;nearest=t}
      if(t.chasing||t.memory>0){
        const proximity=clamp(1-d/(t.boss?104:80))
        danger=Math.max(danger,(t.chasing?1:.45)*(.23+.77*proximity))
      }
    }
    if(nearest&&closest<56&&now>=this.vocalAt&&rate===1){
      const roar=nearest.chasing&&(nearest.boss||Math.random()<.44)
      this.event(roar?'roar':'breath',0,1,nearest)
      this.vocalAt=now+(roar?7:4)+5*Math.random()
    }
    if(!dead&&supply&&f.gasFraction<=.25&&now>=this.supplyAt){
      const distance=f.pos.distanceTo(supply)
      if(distance<30){
        const e=this.emitter(supply,1,45)
        this.play('ring',.28,1.82,0,0,e)
        this.supplyAt=now+1.3+distance*.06
      }
    }
    if(pursuit){
      const level=(f.settings.music??70)/100
      this.music.gain.setTargetAtTime(level,now,.04)
      pursuit.amp.gain.setTargetAtTime(.8*clamp(danger*1.7),now,danger?.56:1.28)
      drums.amp.gain.setTargetAtTime(.39*clamp((danger-.43)*2.1),now,danger?.28:.62)
    }
    return duck
  }
}

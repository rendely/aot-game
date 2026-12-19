import {Quaternion} from 'three'
import {clamp,smooth,v} from './math.js'

const down=v(0,-1,0),up=v(0,1,0)
export const RELEASE=1.04
const ease=(time,start,end)=>smooth((time-start)/(end-start))

// Two links meet at the elbow. Keep it down and outside the chest as the
// wrist rises, then rotate the palm upright independently of the forearm.
function hold(limb,wrist,grip){
  const {arm,elbow,palm,fingers,s}=limb
  const dir=wrist.sub(arm.position),length=dir.length()
  dir.normalize()
  const upper=1.75,lower=1.585
  const d=clamp(length,upper-lower+.01,upper+lower)
  const along=(d*d+upper*upper-lower*lower)/(2*d)
  const pole=v(s,-1,-.45)
  pole.addScaledVector(dir,-pole.dot(dir)).normalize()
  const bend=pole.multiplyScalar(Math.sqrt(Math.max(0,upper*upper-along*along))).addScaledVector(dir,along)
  const forearm=dir.multiplyScalar(d).sub(bend).normalize()
  arm.scale.y=Math.max(1,length/(upper+lower))
  arm.quaternion.setFromUnitVectors(down,bend.normalize())
  const rotation=new Quaternion().setFromUnitVectors(down,forearm)
  elbow.quaternion.copy(arm.quaternion).invert().multiply(rotation)
  palm.rotation.set(0,0,Math.PI)
  palm.quaternion.premultiply(rotation.invert())
  fingers.rotation.x=-.18-1.52*grip
}

// The fatal contact stops gameplay immediately. Only the two rigs and the
// camera move from here on, so R can discard the entire shot at any point.
export class Capture {
  age=0
  point=v()
  constructor(t,start,kind,time,world){
    this.t=t
    this.start=start.clone()
    this.kind=kind
    this.time=time
    this.world=world
    this.direct=t.attack.type==='bite'
    this.limb=t.body.limbs.find(l=>l.s===t.hand)
    this.actor={...t,attack:{...t.attack},pivot:0,speed:0}
    this.impact=this.direct?.78:1.22
    if(kind==='throw'){
      // Cast the throw toward the street, stopping at a nearer wall or roof.
      const scale=t.height/10
      this.launch=t.body.root.localToWorld(v(t.hand*1.48,7.8-2.3*t.bend,2.55))
      const path=v(t.hand*.8*scale,.38-this.launch.y,3.6*scale).applyAxisAngle(up,t.yaw)
      const distance=path.length()
      path.normalize()
      const travel=world.cast(this.launch,path,distance,null,.38)
      this.land=this.launch.clone().addScaledVector(path,travel)
      this.impact=RELEASE+clamp(.5*Math.sqrt(travel/15),.4,.75)
    }
  }

  get done(){return this.age>=this.impact+.58}

  advance(dt,sound){
    if(this.done)return
    const before=this.age
    this.age+=dt
    if(this.kind==='throw'&&before<RELEASE&&this.age>=RELEASE)sound.event('fling',this.t.hand)
    if(before<this.impact&&this.age>=this.impact)sound.event(this.kind==='bite'?'snap':this.kind)
  }

  pose(pilot){
    const {actor,age,impact,kind,direct,point,start}=this
    const {body,hand:s,height,attack}=actor
    const lift=ease(age,.08,direct?.59:.96),close=ease(age,impact-.12,impact)
    const slack=ease(age,impact,impact+.37),bite=kind==='bite',toss=kind==='throw'
    const swing=toss?ease(age,.78,1.25):0
    // Unwind the original crouch, respecting Bastion's damaged knees.
    attack.age=attack.windup+(direct?.68+.32*lift:lift)*attack.recovery
    body.pose(actor,start,this.time+age)
    const {spine,head,jaw,mouth}=body
    spine.rotation.x+=swing*.52+(bite?-.14*lift+.22*close:.11*slack)
    spine.rotation.y+=s*(toss?.45*lift-.85*swing:-.14*lift)
    head.rotation.set(bite?-.34*lift+.5*close:.21+.24*slack,s*(bite?0:.31*lift),-.1*s*lift)
    const gape=bite?ease(age,0,direct?.32:.89)*(1-close):0
    jaw.rotation.x=.04+.76*gape
    jaw.position.z=.06+.19*gape
    mouth.scale.y=.146+.16*gape
    mouth.position.y=.426-.15*gape

    const scale=height/10
    const hand=v(s*1.22,3.55-.46*slack,2.18-.28*close)
    if(toss)hand.set(s*2.18,4.82,.86)
    hand.lerp(spine.worldToLocal(start.clone()),1-lift)
    if(bite){
      const teeth=head.localToWorld(v(0,.33-.14*gape,.72+.12/scale-.38*close))
      if(direct){
        // At face height the contact volume can extend inside the skull.
        // Keep the pilot on the camera side of the open jaw until it snaps.
        head.worldToLocal(point.copy(start))
        point.z=Math.max(.79+.36/scale,point.z)
        head.localToWorld(point)
      }else point.copy(start)
      point.lerp(teeth,ease(age,0,direct?.48:1.08))
      hand.copy(spine.worldToLocal(point.clone()))
      hand.x+=s*(.34+1.4*close)
      hand.y-=.2+.62*close
      hand.z+=.32*close
    }else if(toss){
      hand.lerp(spine.worldToLocal(this.launch.clone()),ease(age,.76,RELEASE))
      const flight=clamp((age-RELEASE)/(impact-RELEASE))
      hand.y-=1.92*ease(age,RELEASE,RELEASE+.3)
      point.copy(spine.localToWorld(hand.clone()))
      if(age>=RELEASE){
        point.copy(this.launch).lerp(this.land,flight)
        point.y+=.5*32*(impact-RELEASE)**2*flight*(1-flight)
      }
    }else point.copy(spine.localToWorld(hand.clone()))

    if(!direct){
      // The wrist sits just below the pilot's belt. Fingers wrap across
      // the front and open again at the instant of release.
      hand.y-=.405-.32/scale
      hand.z-=.205+.055/scale
      const grip=toss?1-ease(age,.94,RELEASE):bite?.76*(1-close):.64+.36*close
      hold(this.limb,hand,grip)
    }
    body.root.updateMatrixWorld()
    pilot.captured(this)
  }

  frame(cam,pivot,motion){
    const {t,age,point,world,impact,kind}=this
    const follow=kind==='throw'?ease(age,.78,impact):0
    const push=ease(age,0,impact)
    const shock=motion&&age>=impact?Math.sin((age-impact)*57)*(1-clamp((age-impact)/.28))**2:0
    const scale=Math.sqrt(t.height/15)
    const head=t.body.head.getWorldPosition(v()).sub(point).clampLength(0,2.1*scale)
    pivot.copy(point).addScaledVector(head,.19*(1-follow))
    pivot.y+=.15+.13*shock
    const angle=t.yaw+t.hand*((kind==='crush'?-.15:kind==='bite'?.72:.44)+.34*follow+(motion?.21*(1-push):0))
    const dir=v(Math.sin(angle),-.1+.55*follow,Math.cos(angle)).normalize()
    const boom=(6.2-2.25*push+2.3*follow)*scale
    let distance=world.cast(pivot,dir,boom,null,.18)
    // If a facade crowds the shot, look along the street before zooming in.
    if(distance<boom*.52){
      const alternate=v()
      for(const offset of [-.8,.8,-1.5,1.5]){
        alternate.set(Math.sin(angle+offset),dir.y,Math.cos(angle+offset)).normalize()
        const room=world.cast(pivot,alternate,boom,null,.18)
        if(room>distance){
          dir.copy(alternate)
          distance=room
        }
        if(distance>=boom*.8)break
      }
    }
    cam.position.copy(pivot).addScaledVector(dir,Math.max(.05,distance-.05))
    cam.position.y=Math.max(.35,cam.position.y)
    cam.fov=49+7*follow-4*shock
    cam.updateProjectionMatrix()
    cam.lookAt(pivot)
    cam.rotateZ(.041*shock*t.hand)
    cam.updateMatrixWorld()
  }
}

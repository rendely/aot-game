import {clamp,lerp,smooth,v} from './math.js'

const up=v(0,1,0)
export const RELEASE=1.04
const ease=(time,start,end)=>smooth((time-start)/(end-start))

// Save only animated joints once per capture. Always interpolate from the
// same pose, so the handoff takes the same time at any render frame rate.
function snapshot(nodes){
  return nodes.map(node=>({node,rotation:node.quaternion.clone(),position:node.position.clone(),length:node.scale.y}))
}
function blend(joints,weight){
  for(const {node,rotation,position,length} of joints){
    node.quaternion.slerp(rotation,weight)
    node.position.lerp(position,weight)
    node.scale.y=lerp(node.scale.y,length,weight)
  }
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
    this.rear=t.attack.contact&&t.body.spine.worldToLocal(start.clone()).z<0
    this.limb=t.body.limbs.find(l=>l.s===t.hand)
    this.sideCatch=t.attack.contact&&this.limb.fingers.getWorldPosition(v()).distanceTo(start)<this.limb.hand.span
    this.actor={...t,attack:{...t.attack},pivot:0,speed:0}
    this.impact=this.direct?.78:kind==='throw'?.84:1.22
    if(kind==='throw'){
      // Cast the throw toward the street, stopping at a nearer wall or roof.
      const scale=t.height/10
      this.launch=t.body.root.localToWorld(v(t.hand*1.48,7.8-2.3*t.bend,2.55))
      // Allow room for the gas tanks under the pilot's back on landing.
      const clearance=.52
      const path=v(t.hand*.8*scale,clearance-this.launch.y,3.6*scale).applyAxisAngle(up,t.yaw)
      const distance=path.length()
      path.normalize()
      const travel=world.cast(this.launch,path,distance,null,clearance)
      this.land=this.launch.clone().addScaledVector(path,travel)
      this.landing=RELEASE+clamp(.5*Math.sqrt(travel/15),.4,.75)
    }
  }

  get done(){return this.age>=(this.landing??this.impact)+.68}

  advance(dt,sound){
    if(this.done)return
    const before=this.age
    this.age+=dt
    if(before<this.impact&&this.age>=this.impact)sound.event(this.kind==='bite'?'snap':'crush')
    if(this.kind==='throw'){
      if(before<RELEASE&&this.age>=RELEASE)sound.event('fling',this.t.hand)
      if(before<this.landing&&this.age>=this.landing)sound.event('throw')
    }
  }

  enter(pilot,cam){
    const body=this.t.body,belt=pilot.pivot.getWorldPosition(v())
    const boom=cam.position.clone().sub(belt)
    this.entry={
      belt,rotation:cam.quaternion.clone(),fov:cam.fov,distance:boom.length(),
      angle:Math.atan2(boom.x,boom.z),pitch:Math.atan2(boom.y,Math.hypot(boom.x,boom.z)),
      giant:snapshot([body.hips,body.spine,body.head,body.jaw,
        ...body.limbs.flatMap(l=>[l.thigh,l.knee,l.ankle,l.arm,l.elbow,...l.hand.joints])]),
      pilot:snapshot([pilot.pivot,pilot.hips,pilot.chest,pilot.head,
        ...pilot.arms.flatMap(a=>[a.shoulder,a.elbow]),...pilot.legs.flatMap(l=>[l.hip,l.knee])]),
      yaw:pilot.root.rotation.y
    }
  }

  pose(pilot,cam){
    if(cam&&!this.entry)this.enter(pilot,cam)
    const {actor,age,impact,kind,direct,point,start}=this
    const {body,hand:s,height,attack}=actor,scale=height/10
    const lift=ease(age,.08,direct?.59:.96),close=ease(age,impact-.14,impact)
    const slack=ease(age,impact,impact+.37),bite=kind==='bite',toss=kind==='throw'
    const recoil=close*(1-ease(age,impact,impact+.18))
    const swing=toss?ease(age,.78,1.25):0
    // Unwind the original crouch, respecting Bastion's damaged knees.
    attack.age=attack.windup+(direct?.68+.32*lift:lift)*attack.recovery
    body.pose(actor,start,this.time+age)
    const {spine,head,jaw}=body
    spine.rotation.x+=swing*.25+(bite?-.14*lift+.22*close:.11*slack)
    spine.rotation.y+=s*(toss?.24*lift-.52*swing:-.14*lift)
    head.rotation.set(bite?-.34*lift+.38*close+.12*recoil:.21+.24*slack,s*(bite?0:.31*lift),-.1*s*lift)
    const gape=bite?ease(age,0,direct?.32:.89)*(1-close):0
    // The belt and folded tanks have a fixed thickness in world units.
    // Leave that space between the jaws even on the smallest Titan.
    jaw.rotation.x=.04+.76*gape+(bite?.66*close/scale:0)
    jaw.position.z=.06+.19*gape

    const grasp=this.limb.hand
    const hand=v(s*1.36,3.55-.46*slack+.11*recoil,2.82-.24*close)
    if(toss)hand.set(s*2.06,4.24,1.98)
    if(bite)hand.set(s*.73,3.88,2.12)
    const from=body.root.worldToLocal(start.clone())
    if(this.rear){
      from.x=s*Math.max(s*from.x,3.28)
      from.z=Math.min(from.z,-1.35)
      from.y=Math.max(from.y,.6*grasp.span/scale)
    }else grasp.pickup(from)
    const carry=ease(age,.22,.91)
    hand.lerp(spine.worldToLocal(body.root.localToWorld(from)),1-carry)
    if(this.rear)hand.x+=s*1.53*Math.sin(Math.PI*carry)
    if(toss)hand.lerp(spine.worldToLocal(this.launch.clone()),ease(age,.76,RELEASE))
    point.copy(spine.localToWorld(hand.clone()))
    if(bite){
      const teeth=head.localToWorld(v(0,.395-.17*gape-(.135*close+.05*slack)/scale,.72+.302/scale-.166*close))
      if(direct){
        head.worldToLocal(point.copy(start))
        point.z=Math.max(.79+.36/scale,point.z)
        head.localToWorld(point)
      }
      // Open on the side of the jaw. The hand peels outward while the
      // pilot tips between the teeth, then drops clear of the chest.
      point.lerp(teeth,direct?ease(age,0,.48):ease(age,.89,1.13))
      hand.x+=s*1.51*ease(age,.8,1.02)
      hand.y-=2.29*ease(age,.96,1.45)
    }else if(toss&&age>=RELEASE){
      const flight=clamp((age-RELEASE)/(this.landing-RELEASE))
      point.copy(this.launch).lerp(this.land,flight)
      point.y+=.5*32*(this.landing-RELEASE)**2*flight*(1-flight)
      hand.addScaledVector(v(.81*s,-1.83,.88).applyQuaternion(spine.quaternion.clone().invert()),
        ease(age,RELEASE,RELEASE+.34))
    }

    const entry=this.entry,weight=1-ease(age,0,.24)
    if(entry&&weight){
      point.lerp(entry.belt,1-ease(age,0,this.sideCatch?.12:.18))
      // A side impact starts beside the hanging wrist. Curve around its
      // outside. At street level clear both knees before moving sideways.
      if(this.sideCatch){
        const arc=Math.sin(Math.PI*clamp(age/.11))
        point.addScaledVector(v(s,0,0).applyAxisAngle(up,actor.yaw),.64*grasp.span*arc*arc)
      }else if(this.rear){
        // Sweep the palm beneath the boots before locking onto the belt.
        point.y+=.21*Math.sin(Math.PI*clamp((age-.06)/.18))**2
      }else if(start.y<height*.2){
        const local=body.root.worldToLocal(point)
        const belt=body.root.worldToLocal(entry.belt.clone())
        local.x=lerp(belt.x,local.x,ease(age,.055,.175))
        body.root.localToWorld(point)
      }
    }
    const around=this.rear?1-ease(age,.32,.78):0
    const turn=grasp.yaw+s*.26*ease(age,.47,.92)+s*2.55*around
    const pitch=.78*clamp(1.23-start.y/(height*.58))*(1-ease(age,.48,.72))
    const held=direct?0:1-(bite?ease(age,.89,1.16):toss?ease(age,RELEASE,RELEASE+.29):0)
    this.gripYaw=turn*held
    this.gripPitch=pitch*held
    pilot.captured(this)
    if(!direct){
      const release=bite?ease(age,.66,.82):toss?ease(age,.89,RELEASE):0
      const grip=(.79+.21*close-.06*slack)*ease(age,.24,.48)*(1-release)
      const roll=(pilot.pivot?.rotation.z??0)*(1-(bite?ease(age,.81,1.12):toss?release:0))
      const clear=toss?.49*ease(age,.96,RELEASE):bite?.34*ease(age,.77,.87):0
      grasp.reach(hand,{roll,approach:1-ease(age,.13,.3),clearance:clear,turn,pitch,around})
      const relax=bite?ease(age,1.03,1.42):toss?ease(age,RELEASE+.12,RELEASE+.48):0
      grasp.curl(grip+.29*relax,1-relax)
    }
    if(entry&&weight){
      blend(entry.giant,weight)
      if(this.rear&&age<.12)this.limb.arm.rotation.z+=s*.31*Math.sin(Math.PI*age/.12)**2
      blend(entry.pilot,weight)
      const yaw=entry.yaw-pilot.root.rotation.y
      pilot.root.rotation.y+=Math.atan2(Math.sin(yaw),Math.cos(yaw))*weight
      pilot.root.position.y=point.y-pilot.pivot.position.y
    }
    body.root.updateMatrixWorld()
  }

  frame(cam,pivot,motion){
    const {t,age,point,world,impact,kind}=this
    const follow=kind==='throw'?ease(age,.9,this.landing):0
    const push=ease(age,0,impact)
    const since=age-(age>=this.landing?this.landing:impact)
    const shock=motion&&since>=0?Math.sin(since*57)*(1-clamp(since/.28))**2:0
    const entry=this.entry,blendIn=entry?ease(age,0,this.direct?.34:.46):1
    const scale=Math.sqrt(t.height/15)
    const head=t.body.head.getWorldPosition(v()).sub(point).clampLength(0,2.1*scale)
    pivot.copy(point).addScaledVector(head,.19*(1-follow)*blendIn)
    pivot.y+=(.15+.13*shock)*blendIn
    const front=(kind==='crush'?-.6:kind==='bite'?lerp(-.51,.7,ease(age,.54,1.12)):-.31)+.34*follow+(motion?.21*(1-push):0)
    let angle=t.yaw+t.hand*(this.rear?lerp(2.18,front,ease(age,.22,1.12)):front)
    // On release frame the pilot at human scale, even after a long throw.
    const overFist=t.boss&&kind!=='bite'?.22*(1-follow):0
    let pitch=Math.atan(-.1+overFist+.95*follow),boom=lerp((6.2-2.25*push)*scale,4.4,follow)
    // Orbit about the belt instead of cutting across it when the chase
    // camera starts on the opposite side of the pilot.
    if(blendIn<1){
      const delta=angle-entry.angle
      entry.yawArc??=Math.round(delta/(2*Math.PI))*2*Math.PI
      angle=lerp(entry.angle+entry.yawArc,angle,blendIn)
      pitch=lerp(entry.pitch,pitch,blendIn)
      boom=lerp(entry.distance+.05,boom,blendIn)
    }
    const dir=v(Math.sin(angle),Math.tan(pitch),Math.cos(angle)).normalize()
    let distance=world.cast(pivot,dir,boom,null,.18)
    // If a facade crowds the shot, look along the street before zooming in.
    if(blendIn===1&&distance<boom*.52){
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
    if(blendIn<1)cam.fov=lerp(entry.fov,cam.fov,blendIn)
    cam.updateProjectionMatrix()
    cam.lookAt(pivot)
    if(blendIn<1)cam.quaternion.slerp(entry.rotation,1-ease(age,0,.16))
    cam.rotateZ(.041*shock*t.hand)
    cam.updateMatrixWorld()
  }
}

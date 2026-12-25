import { v, clamp, damp } from './math.js'
import { LIMIT, roofAt, spawn } from './world.js'
import { Flow } from './flow.js'
import { JUMP_BUFFER, SurfaceJump } from './jump.js'
import {DEFAULT_GAS,STRIKE_GAS} from './gas.js'
import { Rope } from './rope.js'

export const DEFAULT_GRAPPLE_RANGE=100
export const DEFAULT_GRAPPLE_ANGLE=20
export const DEFAULT_RELEASE_ANGLE=90
export const DEFAULT_GRAPPLE_SPEED=350
const RADIUS=.42
const RIG_HEIGHT=1.05, REACH=2.45, SLIDE_SPEED=13
const BOOST_ANGLE=60*Math.PI/180
// Keep the magnitude of a level boost while redirecting the thrust.
const BOOST_THRUST=Math.hypot(36,19)
const GROUND_BURST=Math.hypot(5.7,10),AIR_BURST=Math.hypot(5.7,3)
const FAN=[0,-.05,.065,.15,.26,.42,.62,.88]
// Treat the street as a flat roof for cable contact only. Adding a solid
// to the world would also block camera, sight, and rope clearance casts.
const EDGE=LIMIT+5
const STREET={x:0,z:0,x0:-EDGE,x1:EDGE,z0:-EDGE,z1:EDGE,top:0,slope:0}

// Each reel starts its curve on contact, independently of projectile travel
// and the other reel. Both movement models default to constant acceleration.
export const curveDefaults={flowCurve:'constant',classicCurve:'constant'}
export const curveKey=settings=>settings.flow?'flowCurve':'classicCurve'
export function pullScale(curve,seconds){
  if(curve==='ramp')return clamp(seconds/.2)
  if(curve==='burst'){
    const t=clamp(seconds/.5)
    return 1.75-t*t*(3-2*t)
  }
  return 1
}

const makeHook = side => ({
  side, active:false, held:false, blocked:false, age:0, cooldown:0,
  target:null, aim:v(), point:v(), preview:v(), dir:v(), length:0, hit:{}, last:null,
  launch:v(),launchDir:v(),tip:v(),returning:false,caught:false,
  targetNode:null,node:null,local:v(),napeAim:false,
  follow(){
    this.node.localToWorld(this.point.copy(this.local))
    if(this.caught)this.tip.copy(this.point)
  },
  rope:new Rope(),
  get pivot(){return this.rope.edge?this.rope.bend:this.point},
  normal:v(),roof:false,pinned:false,swing:false
})
const holdsRoof=(h,b)=>h.roof&&h.object===b&&h.caught&&h.held

// At a roof edge prefer the top surface. At vertical corners choose
// the face approached from outside rather than the adjacent side.
function classifyAnchor(h,origin){
  const {normal:n,point:p,object:b}=h
  n.set(0,0,0)
  h.roof=!h.node&&!!b&&Math.abs(p.y-roofAt(b,p.x,p.z))<.001
  if(!b||h.node||h.roof)return
  if(Math.abs(p.x-b.x0)<.001&&origin.x<b.x0)n.x=-1
  else if(Math.abs(p.x-b.x1)<.001&&origin.x>b.x1)n.x=1
  else if(Math.abs(p.z-b.z0)<.001&&origin.z<b.z0)n.z=-1
  else if(Math.abs(p.z-b.z1)<.001&&origin.z>b.z1)n.z=1
}

export class Flight {
  pos=spawn.clone()
  velocity=v()
  origin=v()
  forward=v()
  right=v()
  look=v()
  boostDirection=v()
  ray=v()
  intent=v()
  sweep=v()
  pull=v()
  previous=v()
  holdPos=v()
  span=v()
  offset=v()
  hooks=[makeHook(-1),makeHook(1)]
  keys=new Set()
  flow=new Flow()
  leap=new SurfaceJump()
  tricks=[]
  trick=null

  constructor(world,settings={},sound,camera=this.origin,combat=null){
    this.world=world
    this.combat=combat
    this.settings=settings
    this.sound=sound
    this.camera=camera.isCamera?camera:null
    this.sight=this.camera?.position??camera
    this.reset()
  }
  reset(start=spawn){
    this.gasFraction=1
    this.trick=null
    this.flow.reset()
    this.leap.reset()
    this.pos.copy(start)
    this.velocity.set(0,0,0)
    this.keys.clear()
    this.yaw=0
    this.pitch=-.085
    this.grounded=true
    this.coyote=.1
    this.jump=0
    this.boosting=this.diving=false
    this.swingCount=0
    this.slideBrake=0
    this.landing=0
    this.bank=0
    this.runCycle=0
    this.nearWall=0
    this.aimTimer=0
    for(const h of this.hooks){
      h.rope.clear()
      Object.assign(h,{active:false,held:false,blocked:false,pinned:false,swing:false,
        caught:false,returning:false,target:null,object:null,node:null,targetNode:null,napeAim:false,age:0,cooldown:0,last:null})
    }
    this.basis()
  }

  // Draw without replacement. A normal launch gets a timer too, so a
  // simultaneous jump and boost only draw once.
  startTrick(){
    if(!this.settings.tricks||this.trick||this.combat?.dash)return
    if(!this.tricks.length)this.tricks.push('front','back','left','right',null,null)
    const [kind]=this.tricks.splice(Math.floor(Math.random()*this.tricks.length),1)
    const airtime=2*this.velocity.y/(24*this.settings.gravity)
    this.trick={kind,age:0,duration:clamp(airtime*.88,.38,.58)}
  }

  rigPosition(out){
    out.copy(this.pos).y+=RIG_HEIGHT
    return out
  }

  basis(){
    this.forward.set(-Math.sin(this.yaw),0,-Math.cos(this.yaw))
    this.right.set(-this.forward.z,0,this.forward.x)
    this.look.copy(this.forward).multiplyScalar(Math.cos(this.pitch))
    this.look.y=Math.sin(this.pitch)
    // Gas follows horizontal heading independently of grapple aim.
    this.boostDirection.copy(this.forward).multiplyScalar(Math.cos(BOOST_ANGLE)).setY(Math.sin(BOOST_ANGLE))
    this.rigPosition(this.origin)
    // Offset perpendicular to the view so pitching up keeps the V open.
    const spread=Math.tan((this.settings.grappleAngle??DEFAULT_GRAPPLE_ANGLE)*Math.PI/360)
    for(const h of this.hooks)h.aim.copy(this.look).addScaledVector(this.right,h.side*spread).normalize()
  }

  get capacity(){return this.settings.gasCapacity??DEFAULT_GAS}
  get gas(){return this.gasFraction*this.capacity}
  get canStrike(){return this.gas>=STRIKE_GAS}
  consume(units){
    this.gasFraction=Math.max(0,this.gasFraction-units/this.capacity)
    if(this.gasFraction>1e-10)return
    this.gasFraction=0
    this.boosting=this.diving=false
    for(const h of this.hooks){
      this.detach(h,true)
      h.target=null
    }
  }

  get grappleRange(){return this.settings.grappleRange??DEFAULT_GRAPPLE_RANGE}
  get grappleSpeed(){return this.settings.grappleSpeed??DEFAULT_GRAPPLE_SPEED}

  sightHit(origin,dir,range,hit){
    hit.node=null
    let distance=this.world.cast(origin,dir,range,hit)
    if(dir.y<0){
      const floor=-origin.y/dir.y
      if(floor>=0&&floor<distance&&Math.abs(origin.x+floor*dir.x)<=EDGE&&Math.abs(origin.z+floor*dir.z)<=EDGE){
        distance=floor
        hit.object=STREET
      }
    }
    if(this.settings.titans&&this.combat){
      for(const t of this.combat.titans)if(t.hp)distance=t.body.cast(t,origin,dir,distance,hit)
    }
    return distance
  }

  preferMark(h,replace=false){
    if(!this.settings.assist||!this.settings.titans||!this.camera||!this.combat)return false
    const mark=this.combat.aimMark(this)
    if(!mark)return false
    // Both hooks can converge on the mark, regardless of the V angle.
    // Don't auto-chain a line to the Titan it's already pulling toward.
    if(replace&&h.object===mark.t)return true
    h.target=mark.t
    h.napeAim=true
    h.targetNode=mark.node
    h.preview.copy(mark.point)
    if(mark.radius)h.preview.addScaledVector(this.ray.subVectors(this.origin,mark.point).normalize(),mark.radius)
    return true
  }

  acquire(h,replace=false) {
    const {world,origin,sight,ray,forward,right,pitch}=this
    const range=this.grappleRange
    h.target=null
    h.targetNode=null
    h.napeAim=false
    if(this.preferMark(h,replace))return
    // Aim from the camera through this reel's sight. Check actual reach
    // and visibility from the rig so a nearby roof can still block a shot.
    const t=this.sightHit(sight,h.aim,range+sight.distanceTo(origin),h.hit)
    if(h.hit.object){
      h.preview.copy(sight).addScaledVector(h.aim,t)
      if(h.hit.object===STREET)h.preview.y=0
      ray.subVectors(h.preview,origin)
      const distance=ray.length()
      if((!this.settings.flow||h.preview.y>=0)&&distance<=range&&distance>=(this.settings.assist?5.2:2.5)&&
         ray.dot(this.look)>0&&ray.dot(right)*h.side>0&&
         (!replace||(!this.settings.assist&&h.hit.object!==h.object&&ray.dot(forward)>12))&&
         world.cast(origin,ray.normalize(),distance)>=distance-.08){
        h.target=h.hit.object
        h.targetNode=h.hit.node
        return
      }
    }
    if(!this.settings.assist)return

    // On a miss, search around that same sight on its own side only.
    const center=Math.atan2(h.aim.dot(right)*h.side,h.aim.dot(forward))
    const aim=clamp(pitch+.075,-1.22,1.34)
    const groundLift=clamp((12-origin.y)/12)*.26
    const predictive=this.settings.flow&&this.velocity.lengthSq()>100
    if(predictive)this.flow.plan(this)
    let best=Infinity
    for(const offset of FAN){
      if(center+offset<=0)continue
      const a=(center+offset)*h.side
      const dx=forward.x*Math.cos(a)+right.x*Math.sin(a)
      const dz=forward.z*Math.cos(a)+right.z*Math.sin(a)
      for(const angle of [aim+groundLift+.13,aim,aim+.38,.02,-.23,-.52,-.87,.83]){
        const elev=clamp(angle,-1.25,1.38)
        ray.set(dx*Math.cos(elev),Math.sin(elev),dz*Math.cos(elev))
        const distance=world.cast(origin,ray,range,h.hit)
        const b=h.hit.object
        if(!b||distance<5.2||(replace&&b===h.object)) continue
        const x=origin.x+ray.x*distance, z=origin.z+ray.z*distance
        const y=origin.y+ray.y*distance, top=roofAt(b,x,z)
        const flat=distance*Math.cos(elev)
        // Raising a hit on a vertical face keeps it visible and favors high anchors.
        const height=clamp(origin.y+flat*Math.tan(clamp(aim+groundLift+.19,-1.24,1.28)), y, top-.04)
        const dy=height-origin.y
        const len=Math.hypot(flat,dy)
        if(len>range||height<.6||height<b.bottom) continue
        const pitchError=Math.atan2(dy,flat)-aim-groundLift-.16
        let cost=Math.abs(offset)*1.6+Math.abs(pitchError)*1.65
        if(!predictive)cost+=Math.abs(len-60)*.004
        if(len<18) cost+=(18-len)*.079
        if(b===h.last&&h.cooldown>-.24) cost+=.95
        if(dy<0&&pitch>-.35) cost+=Math.min(.45,-dy*.026)
        if(predictive){
          if(replace&&(x-origin.x)*forward.x+(z-origin.z)*forward.z<12)continue
          const score=this.flow.score(this,b,x,height,z,len)
          if(score===Infinity)continue
          cost+=score
        }
        if(cost>=best) continue
        if(height>y+.08){
          ray.set(x-origin.x,dy,z-origin.z).normalize()
          if(world.cast(origin,ray,len)<len-.05) continue
        }
        h.preview.set(x,height,z)
        h.target=b
        best=cost
      }
    }
  }

  detach(h,automatic=false){
    if(h.active){
      // Capture the contact before retraction can move the tip on this tick.
      if(h.caught)this.onHookContact?.(h,true)
      h.pinned=false
      h.last=h.object
      h.active=false
      h.caught=false
      h.node=null
      h.returning=true
      h.cooldown=automatic?.055:0
      h.blocked=automatic&&!this.settings.chain
      h.target=null
      this.sound.event('release',h.side)
    }
    if(!automatic){ h.blocked=false; h.last=null; h.cooldown=0; h.swing=false; h.target=null }
  }

  fire(h,boost=false){
    if(!this.gas)return
    h.rope.clear()
    h.swing||=boost
    h.active=true
    h.age=0
    h.object=h.target
    h.point.copy(h.preview)
    h.node=h.targetNode
    if(h.node)h.node.worldToLocal(h.local.copy(h.point))
    classifyAnchor(h,this.origin)
    h.launch.copy(this.origin)
    h.launchDir.subVectors(h.point,h.launch).normalize()
    h.tip.copy(this.origin)
    h.length=this.origin.distanceTo(h.point)
    h.travel=h.length/this.grappleSpeed
    h.caught=false
    this.sound.event('hook',h.side)
  }

  retract(h,dt){
    // Spend one travel budget across both legs, even on the tick the tip
    // rounds the edge. A moving rig can also unwrap the line mid-return.
    let step=this.grappleSpeed*dt
    const rope=h.rope
    rope.route(this.world,this.origin,h.tip)
    if(rope.edge){
      if(rope.tail>step+1e-8){
        h.tip.lerp(rope.bend,step/rope.tail)
        rope.tail-=step
        return
      }
      step=Math.max(0,step-rope.tail)
      h.tip.copy(rope.bend)
      rope.clear()
    }
    const remaining=h.tip.distanceTo(this.origin)
    if(remaining>step+1e-8){
      h.tip.lerp(this.origin,step/remaining)
      return
    }
    h.tip.copy(this.origin)
    h.returning=false
    // Flow can choose a replacement before retraction. Check it again
    // from the new position, or look for a fresh target.
    if(h.target&&!h.targetNode){
      const ray=this.ray.subVectors(h.preview,this.origin)
      const distance=ray.length()
      if(distance>=2.5&&distance<=this.grappleRange&&ray.dot(this.look)>0&&ray.dot(this.right)*h.side>0&&
         this.world.cast(this.origin,ray.normalize(),distance)>=distance-.08)return
    }
    if(!this.combat?.dash)this.acquire(h)
  }

  get wallHook(){return this.hooks.find(h=>h.pinned&&!h.roof)}
  get roofHook(){return this.hooks.find(h=>h.pinned&&h.roof)}

  jumpOnContact(){
    if(!this.keys.has('Space')||!this.hooks.some(h=>h.active&&h.held))return false
    this.jump=JUMP_BUFFER
    return true
  }

  approachingRoof(h,maxGap=this.velocity.y<0?Infinity:REACH){
    if(!h.roof)return false
    const b=h.object,p=this.pos
    if(p.x<b.x0-RADIUS||p.x>b.x1+RADIUS||p.z<b.z0-RADIUS||p.z>b.z1+RADIUS)return false
    const gap=p.y-roofAt(b,clamp(p.x,b.x0,b.x1),clamp(p.z,b.z0,b.z1))
    return gap>=-.001&&gap<=maxGap
  }

  holdRoof(dt){
    this.velocity.set(0,0,0)
    this.pull.set(0,0,0)
    this.boosting=this.diving=false
    this.slideBrake=0
    this.bank=damp(this.bank,0,14,dt)
    if(this.settings.flow)this.flow.reset()
  }

  catchWall(){
    const [a,b]=this.hooks
    const ready=h=>h.caught&&!h.rope.edge&&h.normal.lengthSq()>0
    const left=ready(a),right=ready(b)
    if(!left&&!right)return false
    const nearerRight=right&&(!left||this.origin.distanceToSquared(b.point)<this.origin.distanceToSquared(a.point))
    const anchor=nearerRight?b:a
    const target=this.holdPos.copy(anchor.point)
    // Two hooks on the same face often bring the pilot to a point between
    // them. Catch there without snapping to either distant endpoint.
    const shared=left&&right&&a.object===b.object&&a.normal.equals(b.normal)
    if(shared){
      this.span.subVectors(b.point,a.point)
      const t=this.offset.subVectors(this.origin,a.point).dot(this.span)/Math.max(.001,this.span.lengthSq())
      target.copy(a.point).addScaledVector(this.span,clamp(t))
    }
    if(this.origin.distanceToSquared(target)>REACH*REACH)return false
    target.addScaledVector(anchor.normal,RADIUS+.08)
    target.y=Math.max(target.y-RIG_HEIGHT,this.world.floor(target))
    if(target.y>this.pos.y+REACH)return false
    anchor.pinned=true
    if(shared)a.pinned=b.pinned=true
    this.leap.touchWall(this,anchor.object,anchor.normal.x,anchor.normal.z)
    this.jumpOnContact()
    if(this.jump<=0)this.sound.event('land')
    return true
  }

  holdWall(dt){
    this.pos.lerp(this.holdPos,1-Math.exp(-36*dt))
    if(this.pos.distanceToSquared(this.holdPos)<.0001)this.pos.copy(this.holdPos)
    this.velocity.set(0,0,0)
    this.pull.set(0,0,0)
    this.boosting=this.diving=this.grounded=false
    this.coyote=this.slideBrake=0
    this.leap.rise=this.leap.pulse=0
    this.nearWall=.14
    this.bank=damp(this.bank,0,14,dt)
  }

  pastReleaseAngle(h,origin){
    // Compare the two rig-to-anchor directions in world space. A sliding
    // bend can change the pull direction without passing the actual hook.
    const limit=this.settings.releaseAngle??DEFAULT_RELEASE_ANGLE
    if(limit>=180)return false
    const line=this.ray.subVectors(h.point,origin)
    const cosine=Math.cos(limit*Math.PI/180)
    // Keep equality attached despite rounding. Finish a roof landing or
    // buffered jump when the pilot is already within reach of that surface.
    return h.launchDir.dot(line)<(cosine-1e-10)*line.length()&&
      !(this.velocity.y<=0&&this.approachingRoof(h,REACH))
  }

  // Turn existing momentum around the anchor separately from the powered
  // winch. A perpendicular catch can bend a fast pass without adding speed.
  cables(dt,diving,boost=false){
    const {origin,velocity:vel,forward,settings,hooks,grappleRange:range}=this
    let cost=0
    const speed=Math.hypot(vel.x,vel.z)
    const key=curveKey(settings),curve=settings[key]??curveDefaults[key]
    this.pull.set(0,0,0)
    this.swingCount=0
    this.aimTimer-=dt
    const scan=this.aimTimer<=0
    if(scan) this.aimTimer=1/36
    let tension=0,angularSpeed=0,letGo=false
    for(const h of hooks){
      const down=h.side<0?(this.keys.has('Mouse0')||this.keys.has('KeyQ')):(this.keys.has('Mouse2')||this.keys.has('KeyE'))
      const pressed=down&&!h.held
      if(!down&&h.held){
        if(h.caught&&!h.pinned)letGo=true
        this.detach(h)
      }
      h.held=down
      h.cooldown-=dt
      if(h.returning){this.retract(h,dt);continue}
      if(!this.gas){h.target=null;continue}
      if(!h.active){
        const ready=down&&!h.blocked&&h.cooldown<=0
        if(scan||pressed||(h.targetNode&&down&&!h.blocked))this.acquire(h)
        // A queued transfer may have picked a wall before the mark entered view.
        else if(ready)this.preferMark(h)
        if(ready&&h.target){
          this.fire(h,boost)
          cost+=1.5
        }
        if(!h.active) continue
      }
      h.age+=dt
      if(h.pinned)continue
      let arrived=h.age+1e-10>=h.travel
      if(h.node){
        if(!settings.titans||!h.object.hp||!this.combat.titans.includes(h.object)){
          this.detach(h,true)
          continue
        }
        // Seek a moving point at the selected hook speed. Start the winch
        // curve on actual arrival, even if the target ran toward the shot.
        h.follow()
        const remaining=h.tip.distanceTo(h.point),step=this.grappleSpeed*dt
        arrived=h.caught||remaining<=step
        if(arrived){
          h.tip.copy(h.point)
          if(!h.caught)h.travel=h.age
        }else h.tip.lerp(h.point,step/remaining)
      }else if(!h.caught)h.tip.lerpVectors(h.launch,h.point,arrived?1:h.age/h.travel)
      // Only the part already paid out can catch on an edge. Keep the
      // actual hook fixed and use the first leg for all forces at the rig.
      const landing=this.approachingRoof(h)
      const routed=h.rope.route(this.world,origin,h.tip)
      const dir=h.dir.subVectors(h.pivot,origin)
      const near=Math.max(dir.length(),.001)
      const distance=near+h.rope.tail
      dir.multiplyScalar(1/near)
      // Latch per held input, even during travel. Lock at the actual span
      // on contact or boost, ignoring any stored stretch in the winch.
      if(boost&&!h.swing){
        h.swing=true
        h.length=distance
      }
      const close=distance<=REACH
      const occluded=!routed&&!(landing&&h.rope.hit.object===h.object)
      // A moving anchor releases at arm's length. Space turns that contact
      // into a kick, without pinning the pilot to an animated body.
      if(h.node&&arrived&&!occluded){
        const n=this.offset
        if(this.keys.has('Space')&&h.object.body.contact(origin,.85,n)){
          n.y=0
          if(n.lengthSq()<.01)n.copy(forward).negate()
          n.normalize()
          this.jumpOnContact()
          this.leap.touchWall(this,h.object,n.x,n.z)
          this.leap.takeOff(this)
          continue
        }
        if(distance<.8){this.detach(h,true);continue}
      }
      const finished=close&&!h.node&&!h.roof&&!h.normal.lengthSq()&&!this.keys.has('Space')
      if(finished||distance>range+6||occluded||(arrived&&this.pastReleaseAngle(h,origin))){
        this.detach(h,true)
        continue
      }
      if(!h.caught&&arrived){
        h.caught=true
        this.onHookContact?.(h,false)
        if(h.swing)h.length=distance
        if(!h.swing&&this.grounded&&!this.roofHook&&settings.pull>0){
          vel.y=Math.max(vel.y,8.8*Math.min(1,settings.pull))
          this.grounded=false
          this.coyote=this.slideBrake=0
        }
        // Weight a high catch by the downward speed at impact.
        // A low shot shouldn't turn into a powered climb as we pass under it.
        h.recovery=dir.y>0?clamp((-vel.y-3)/6):0
        if(settings.flow){
          this.sound.event('catch',h.side)
          this.flow.catchLine(speed)
        }
      }
    }
    // A launch costs gas even if the line immediately releases. A passive
    // swing or brace uses no winch power.
    for(const h of hooks)if(h.caught&&!h.pinned&&!h.swing&&settings.pull>0)cost+=2.5*dt
    if(cost)this.consume(cost)
    const brace=this.roofHook
    if(brace){
      // A staggered second shot can finish travelling after touchdown.
      for(const h of hooks)if(holdsRoof(h,brace.object))h.pinned=true
      return 0
    }
    if(this.wallHook||this.catchWall())return 0
    if(settings.flow){
      if(settings.chain&&scan)this.flow.handoff(this)
      if(letGo&&!hooks.some(h=>h.caught))this.flow.release(this)
      this.flow.prepare(this)
    }
    let catchLift=0,upward=0,strongest=0
    for(const h of hooks){
      if(!h.caught)continue
      if(h.swing){this.swingCount++;continue}
      const dir=h.dir,near=origin.distanceTo(h.pivot),distance=near+h.rope.tail,radial=vel.dot(dir)
      tension++
      if(speed>2){
        // Signed lateral fraction. Shorter lines turn faster, with a cap
        // near the anchor. Opposing hooks cancel each other's rotation.
        const side=(vel.x*dir.z-vel.z*dir.x)/speed
        angularSpeed+=side*clamp(speed/near,.95,5)
      }
      const motor=settings.pull*pullScale(curve,h.age-h.travel+dt)
      strongest=Math.max(strongest,motor)
      const winding=diving?0:31*motor
      h.length=clamp(Math.min(h.length-winding*dt,distance+.22),1.8,range)
      const power=diving?43:64
      const winch=power*clamp(1-Math.max(radial,0)/(diving?49:61),.12,1)
      const stretch=Math.max(0,distance-h.length)
      const constraint=clamp(stretch*130+Math.max(-radial,0)*7.5,0,210)
      const force=motor*(winch+constraint)
      this.pull.addScaledVector(dir,force)
      upward+=Math.max(0,force*dir.y)
      // A fast approach throttles the winch even if we're falling. On a
      // high catch, brake that fall and ease out into a shallow climb.
      // Only fill the gap in upward tension, once across both cables.
      if(vel.y>=8||dir.y<=0)h.recovery=0
      if(settings.flow&&!diving&&h.recovery){
        const highPull=motor*h.recovery*clamp((dir.y-.06)/.34)
        catchLift=Math.max(catchLift,Math.min(175,highPull*Math.min(100,(8-vel.y)*5)))
      }
    }
    if(tension){
      const angle=angularSpeed*dt/tension
      const c=Math.cos(angle),s=Math.sin(angle),x=vel.x,z=vel.z
      vel.x=x*c-z*s
      vel.z=x*s+z*c
      const weight=tension===2?.68:1
      this.pull.y+=Math.max(0,catchLift/weight-upward)
      vel.addScaledVector(this.pull,dt*weight)
      if(settings.flow)this.flow.redirect(this,dt,diving,strongest)
    }
    return tension+this.swingCount
  }

  constrainSwing(){
    // A slack rope exerts no force. At full extension, project the rig
    // onto the swing radius and remove only outward velocity. Iterate for
    // two lines because satisfying one can stretch the other.
    const {pos,velocity,offset}=this
    for(let i=0;i<(this.swingCount===2?8:1);i++){
      let corrected=false
      for(const h of this.hooks){
        if(!h.swing||!h.active||!h.caught||h.pinned)continue
        offset.subVectors(pos,h.pivot)
        offset.y+=RIG_HEIGHT
        const distance=offset.length()
        const radius=Math.max(0,h.length-h.rope.tail)
        if(distance<=radius)continue
        // Movement since cables() can cross the limit just as a swing goes taut.
        if(this.pastReleaseAngle(h,this.rigPosition(this.origin))){
          this.detach(h,true)
          this.swingCount--
          continue
        }
        offset.multiplyScalar(1/distance)
        pos.addScaledVector(offset,radius-distance)
        velocity.addScaledVector(offset,-Math.max(0,velocity.dot(offset)))
        if(distance-radius>1e-6)corrected=true
      }
      if(!corrected)break
    }
  }

  // Sweep the rig in short steps so even a taut rope snapping to length
  // cannot carry it through a thin limb. Keep velocity along the surface.
  collideTitans(){
    if(!this.settings.titans||!this.combat)return
    const {pos,previous,velocity,span,offset,ray}=this
    const travel=previous.distanceTo(pos)
    for(const t of this.combat.titans){
      if(!t.hp||Math.hypot(pos.x-t.pos.x,pos.z-t.pos.z)>t.height*.75+travel+1||
          pos.y>t.height*1.15+travel)continue
      t.body.updateColliders()
      const steps=Math.max(1,Math.ceil(travel/.35))
      const step=this.sweep.subVectors(pos,previous).divideScalar(steps)
      pos.copy(previous)
      pos.y+=RIG_HEIGHT
      for(let i=0;i<steps;i++){
        pos.add(step)
        for(const {a,b,r} of t.body.colliders){
          span.subVectors(b,a)
          const fraction=clamp(offset.subVectors(pos,a).dot(span)/span.lengthSq())
          const n=ray.copy(offset).addScaledVector(span,-fraction)
          const radius=r*t.height*.1+.58
          const distance=n.length()
          if(distance>=radius)continue
          if(distance<1e-6)n.copy(this.forward).negate()
          else n.divideScalar(distance)
          pos.addScaledVector(n,radius-distance)
          velocity.addScaledVector(n,-Math.min(0,velocity.dot(n)))
          step.addScaledVector(n,-Math.min(0,step.dot(n)))
          if(this.keys.has('Space')&&this.hooks.some(h=>h.caught&&h.object===t)){
            n.y=0
            if(n.lengthSq()<.01)n.copy(this.forward).negate()
            n.normalize()
            this.jumpOnContact()
            this.leap.touchWall(this,t,n.x,n.z)
            this.leap.takeOff(this)
          }
        }
      }
      pos.y-=RIG_HEIGHT
    }
  }

  moveDirection(){
    const {keys,intent,forward,right}=this
    const strafe=Number(keys.has('KeyD'))-Number(keys.has('KeyA'))
    const throttle=Number(keys.has('KeyW'))-Number(keys.has('KeyS'))
    return intent.copy(forward).multiplyScalar(throttle).addScaledVector(right,strafe).normalize()
  }

  groundMotion(dt){
    if(!this.grounded)return
    const {velocity:vel}=this
    if(this.slideBrake>0){
      // Friction acts against the landing velocity, even with W held.
      const speed=Math.hypot(vel.x,vel.z)
      const remaining=Math.max(0,speed-this.slideBrake*dt)
      const factor=remaining/Math.max(speed,.001)
      vel.x*=factor
      vel.z*=factor
      if(!remaining)this.slideBrake=0
      return
    }
    const intent=this.moveDirection()
    vel.x=damp(vel.x,intent.x*9.5,14,dt)
    vel.z=damp(vel.z,intent.z*9.5,14,dt)
    this.runCycle+=Math.min(10,Math.hypot(vel.x,vel.z))*1.25*dt
  }

  dashClear(origin,point){
    // Sweep the shoulders and head as well as the center ray. Feet can skim
    // a roof, but a low bridge must prevent the sight from turning gold.
    const dir=this.ray.subVectors(point,origin),distance=dir.length()
    this.offset.copy(origin).y+=1.8-RIG_HEIGHT-RADIUS
    return this.world.cast(this.offset,dir.normalize(),distance,null,RADIUS-.001)>=distance
  }

  beginDash(direction,speed,duration){
    this.consume(STRIKE_GAS)
    for(const h of this.hooks){
      this.detach(h,true)
      h.target=h.targetNode=null
      h.swing=h.napeAim=false
    }
    this.trick=null
    this.flow.reset()
    this.leap.reset()
    this.slideBrake=this.jump=this.coyote=this.landing=this.nearWall=this.bank=this.swingCount=0
    this.grounded=this.diving=false
    this.pull.set(0,0,0)
    this.boosting=true
    this.boostDirection.copy(direction)
    this.velocity.copy(direction).multiplyScalar(speed)
    this.sound.event('dash',0,duration)
  }

  moveDash(direction,travel,dt){
    this.previous.copy(this.pos)
    this.pos.addScaledVector(direction,travel)
    this.boostDirection.copy(direction)
    this.velocity.copy(direction).multiplyScalar(travel/dt)
    // A clear center ray can still graze a roof or the bottom of a bridge.
    // Use the ordinary body collision response and interrupt a blocked rush.
    this.offset.copy(this.pos)
    this.resolve(dt,false)
    this.rigPosition(this.origin)
    for(const h of this.hooks)if(h.returning)this.retract(h,dt)
    // Skim a launch roof until the feet clear its lip. Any correction
    // sideways or down means the pilot hit a wall or an overhead span.
    return this.pos.x===this.offset.x&&this.pos.z===this.offset.z&&this.pos.y>=this.offset.y
  }

  endDash(){
    this.boosting=false
    this.jump=0
    this.aimTimer=0
    this.velocity.set(0,0,0)
    this.basis()
  }

  step(dt){
    const {velocity:vel,pos,right,keys,settings}=this
    this.basis()
    // Combat moves the pilot once the strike target has been posed this tick.
    if(this.combat?.dash)return
    if(this.trick){
      this.trick.age+=dt
      if(!settings.tricks||this.grounded||this.wallHook||this.trick.age>=this.trick.duration)this.trick=null
    }
    let boost=this.gas>0&&(keys.has('ShiftLeft')||keys.has('ShiftRight'))
    const dive=this.gas>0&&!boost&&(keys.has('KeyC')||keys.has('ControlLeft')||keys.has('ControlRight'))
    this.landing=damp(this.landing,0,10,dt)
    this.nearWall=Math.max(0,this.nearWall-dt)
    this.coyote-=dt
    this.leap.tick(dt,24*settings.gravity)
    // Jump from an existing contact before held grapples can lift us off it.
    this.leap.takeOff(this)
    if(settings.flow)this.flow.begin(this,dt)
    const hooked=this.cables(dt,dive,boost)
    const powered=hooked>this.swingCount
    if(this.roofHook)return this.holdRoof(dt)
    if(this.wallHook&&!this.leap.takeOff(this)){
      if(settings.flow)this.flow.reset()
      this.holdWall(dt)
      return
    }
    boost=boost&&this.gas>0
    const ignition=boost&&!this.boosting
    const burstScale=settings.flow?this.flow.jet(this,boost,hooked):1
    if(ignition){
      this.sound.event('boost')
      const burst=this.grounded?GROUND_BURST:AIR_BURST
      vel.addScaledVector(this.boostDirection,burst*settings.boost*burstScale)
      if(!this.grounded)this.startTrick()
      this.grounded=false
      this.coyote=0
    }
    this.boosting=boost
    this.diving=dive&&!this.grounded&&this.gas>0
    if(!this.grounded)this.slideBrake=0
    if(!powered||this.slideBrake)this.groundMotion(dt)
    const lateral=vel.dot(right)
    const speed=Math.hypot(vel.x,vel.z)
    vel.y-=24*settings.gravity*dt
    if(powered&&!dive) {
      const lift=34+clamp(speed*.18,0,7)+clamp(this.look.y*14,-7,10)
      vel.y+=dt*Math.min(1,settings.pull)*(settings.flow?this.flow.lift(this,lift):lift)
    }
    if(boost)vel.addScaledVector(this.boostDirection,BOOST_THRUST*dt*settings.boost)
    if(this.diving)vel.y-=36*dt*settings.boost
    if(boost||this.diving)this.consume((ignition?1:0)+(boost?8:5)*dt)
    if(settings.flow){
      this.flow.finish(this,dt,hooked)
    }else{
      this.bank=damp(this.bank,clamp(this.pull.dot(right)*.014-lateral*.022,-1,1),5.5,dt)
    }
    // The temporary upward impulse has its own speed budget. A fast jump
    // should not trade horizontal velocity for height at the airspeed cap.
    const rise=Math.min(this.leap.rise,Math.max(0,vel.y))
    const total=Math.sqrt(Math.max(0,vel.lengthSq()-rise*rise))
    const reward=settings.flow?this.flow.reward:0
    const drag=(.045+total*.0016+Math.max(0,total-49-7*reward)*.056)*(1-.32*reward)
    vel.multiplyScalar(Math.exp(-dt*drag)).clampLength(0,Math.hypot(68+6*reward,rise))
    this.previous.copy(pos)
    pos.addScaledVector(vel,dt)
    if(this.swingCount)this.constrainSwing()
    this.collideTitans()
    const surface=this.resolve(dt,powered||boost)
    // Jump before slide friction. Even a hook still flying to the landing
    // surface must release so it can't reel us back down mid-jump.
    this.leap.takeOff(this,surface)
    this.jump=Math.max(0,this.jump-dt)
  }

  resolve(dt,powered){
    const {pos:p,previous:old,velocity:u,world}=this
    let floor=0,surface=STREET,roofContact=null
    const nearby=world.around(p.x,p.z,1)
    for(const b of nearby){
      const x0=b.x0-RADIUS,x1=b.x1+RADIUS,z0=b.z0-RADIUS,z1=b.z1+RADIUS
      const dx=Math.max(x0-p.x,p.x-x1),dz=Math.max(z0-p.z,p.z-z1)
      if(dx>=0||dz>=0){
        // A pilot sliding straight down a face stays exactly on the boundary.
        // Keep the kick available without renewing the saved impact speed.
        if(b===this.leap.wall&&Math.max(dx,dz)<.001&&p.y+1.8>b.bottom&&
            p.y<roofAt(b,clamp(p.x,b.x0,b.x1),clamp(p.z,b.z0,b.z1)))this.nearWall=.14
        continue
      }
      if(b.bottom&&old.y+1.8<=b.bottom+.001){
        if(p.y+1.8>b.bottom){
          p.y=b.bottom-1.8
          if(this.jumpOnContact())this.leap.ceiling(this,b)
          else u.y=Math.min(u.y,0)
        }
        continue
      }
      const x=clamp(p.x,b.x0,b.x1),z=clamp(p.z,b.z0,b.z1)
      const roof=roofAt(b,x,z)
      const anchored=this.hooks.some(h=>h.caught&&h.object===b&&h.normal.lengthSq()>0)
      // A rising pilot can still hit an uphill face. Compare the feet to
      // the slope at both positions, excluding vaults from below the eave.
      const contact=p.y<=roof&&this.hooks.some(h=>holdsRoof(h,b))&&
        old.y>=roofAt(b,clamp(old.x,b.x0,b.x1),clamp(old.z,b.z0,b.z1))-.001
      const vault=this.settings.flow&&!anchored&&u.y>0&&p.y>roof-1.9&&Math.hypot(u.x,u.z)>11
      if(contact||old.y>=roof-.48||p.y>=roof-.12||vault||(powered&&!anchored&&p.y>roof-1.55&&u.y>0)){
        if(!contact&&vault&&p.y<roof-.12)u.y=Math.max(4,u.y)
        if(roof>floor||(roof===floor&&contact)){
          floor=roof
          surface=b
          roofContact=contact?b:null
        }
        continue
      }

      // Slide along the face. A direct powered impact redirects a fraction
      // of forward speed upward, allowing a vault or a wall jump.
      const nx=dx>=dz?(p.x<b.x?-1:1):0
      const nz=dx<dz?(p.z<b.z?-1:1):0
      if(!this.nearWall||this.leap.wall!==b)this.jumpOnContact()
      this.leap.touchWall(this,b,nx,nz)
      const impact=-(nx*u.x+nz*u.z)
      const speed=Math.hypot(u.x,u.z)
      if(nx)p.x=nx<0?x0:x1
      else p.z=nz<0?z0:z1
      if(impact>0){u.x+=nx*impact;u.z+=nz*impact}
      // A reel can pull us up or down the wall to its anchor.
      if(anchored)continue
      if(this.settings.flow&&speed>8&&impact>0){
        if(impact<speed*.52){
          // Slide along shallow glances without a sudden upward bounce.
          const keep=Math.max(1,.97*speed/Math.hypot(u.x,u.z))
          u.x*=keep;u.z*=keep
          continue
        }
        this.flow.impact()
      }
      if(powered&&impact>.01){
        u.y=Math.max(u.y,Math.min(23,impact*.57+6))
      }else if(impact>13) u.y=Math.max(3,u.y)
    }
    for(const axis of ['x','z']) if(Math.abs(p[axis])>LIMIT+5) {
      const sign=Math.sign(p[axis])
      p[axis]=sign*(LIMIT+5)
      if(u[axis]*sign>0) u[axis]*=-.35
    }
    if(p.y>92){p.y=92;u.y=Math.min(0,u.y)}
    if(!floor&&!this.grounded&&p.y<=0&&this.hooks.some(h=>holdsRoof(h,STREET)))roofContact=STREET
    const snap=this.grounded?Math.max(.12,Math.hypot(u.x,u.z)*dt*1.05):0
    if(roofContact||(p.y<=floor+snap&&u.y<=0)){
      if(this.settings.flow)this.flow.impact()
      if(roofContact){
        this.nearWall=0
        for(const h of this.hooks)if(holdsRoof(h,roofContact))h.pinned=true
      }
      if(!this.grounded||roofContact)this.jumpOnContact()
      const speed=Math.hypot(u.x,u.z)
      if(!this.grounded)this.leap.land(this)
      if(!this.combat?.dash&&!roofContact&&!this.grounded&&this.jump<=0&&speed>=SLIDE_SPEED){
        const duration=clamp(speed/140,.14,.28)
        this.slideBrake=speed/duration
        this.sound.event('slide')
      }
      if(!this.combat?.dash&&!this.grounded&&this.jump<=0&&u.y<-4){
        this.landing=clamp(-u.y/32)
        this.sound.event('land')
      }
      p.y=floor
      u.y=0
      this.grounded=true
      this.coyote=.11
      if(roofContact&&this.jump<=0)this.holdRoof(dt)
      return surface
    }else{
      if(p.y<floor) p.y=floor
      this.grounded=false
    }
  }
}

import {Ray} from 'three'
import {clamp,damp,smooth,v} from './math.js'
import {TitanBody,LANDING,strideLength} from './titans.js'
import {Capture} from './capture.js'

export const DEFAULT_TURN_TIME=4
export const SIGHT=80, HEALTH=1, CUT_TIME=.36
// Radius as a fraction of viewport height. The HUD draws this circle.
export const ATTACK_RADIUS=.0225
// The invisible strike target has twice the diameter of the visible ring.
export const STRIKE_RADIUS=ATTACK_RADIUS*2
const DASH_SPEED=128, CUT_GAP=2.1, EXIT_SPEED=64
const FALL_TIME=1.85
const REACH=2.65, ACTIVE=.20, RECOVERY=.44, BUFFER=.10
const MEMORY=2.6
// Each patrol stays in an open street in both districts, including under the viaduct.
export const patrols=[
  {kind:'Cinder',height:22,run:21,x:2.7,z:48,end:-16},
  {kind:'Slate',height:15,run:18,x:-2,z:-62,end:-185},
  {kind:'Ivory',height:12,run:26,x:90,z:116,end:36},
  {kind:'Slate',height:15,run:18,x:-90,z:94,end:144},
  {kind:'Cinder',height:18,run:21,x:89.5,z:-38,end:-160},
  {kind:'Ivory',height:12,run:26,x:-90,z:-40,end:-184}
]
// Only Kestrel Heights has the open square beyond the East Viaduct.
export const heightsRoster=[...patrols,
  {kind:'Bastion',boss:true,height:75,run:3,x:89.5,z:-22,end:-12}
]
function titan(spec,index){
  const body=new TitanBody(spec.kind,spec.height)
  const t={...spec,body,pos:v(spec.x,0,spec.z),radius:spec.height*.16,hp:HEALTH+body.joints.length,
    mobility:1,bend:0,
    yaw:0,lookYaw:0,scanAt:.26+.149*index,stride:index*1.7,speed:0,pivot:0,returning:false,
    chasing:false,memory:0,lastSeen:v(),velocity:v(),trail:[],attack:null,cooldown:0,flash:0,fall:0,hand:1}
  t.marks=[...body.joints,{part:'nape',node:body.neck,point:body.nape,radius:0}]
  for(const mark of t.marks){
    mark.t=t
    mark.radius*=t.height*.1
  }
  body.pose(t,t.pos,0)
  return t
}

const ray=v(),lead=v()
// Horizontal cut, descending backhand, rising cut. The blade and spray
// share the swipe direction even during a dive straight down.
export function cutAcross(direction,style,out){
  out.set(-direction.z,0,direction.x)
  if(out.lengthSq()<.001)out.set(1,0,0)
  return out.normalize().applyAxisAngle(direction,[0,2.33,-1.22][style])
}

export function clearPath(world,a,b){
  const d=ray.subVectors(b,a).length()
  return d<.001||world.cast(a,ray.multiplyScalar(1/d),d)>=d
}

function exposed(mark){
  return mark.part==='nape'?mark.t.hp===1:mark.t.hp>1&&!mark.cut
}

// A far-side elbow or knee can be hidden by the torso or the opposite limb.
// Test the same posed capsules used for contact with the pilot.
const sightRay=new Ray(),onRay=v()
function visibleJoint(origin,mark){
  sightRay.origin.copy(origin)
  const dir=sightRay.direction.subVectors(mark.point,origin)
  const distance=dir.length()
  if(distance<=mark.radius)return true
  dir.divideScalar(distance)
  for(const {a,b,node,r} of mark.t.body.colliders){
    if(node===mark.node||node===mark.node.parent)continue
    const radius=r*mark.t.height*.1
    if(sightRay.distanceSqToSegment(a,b,onRay)<radius*radius&&
      origin.distanceToSquared(onRay)<(distance-mark.radius)**2)return false
  }
  return true
}

// The HUD and both reels use the same visible point in normalized screen
// coordinates (-1 to 1), including the chase camera's zoom, offset and roll.
export function projectMark(world,cam,mark,out){
  if(!exposed(mark))return false
  const {t,point}=mark
  out.subVectors(cam.position,point)
  if(out.lengthSq()>=SIGHT*SIGHT)return false
  if(mark.part==='nape'?out.dot(t.body.back)<=0:!visibleJoint(cam.position,mark))return false
  out.copy(point).applyMatrix4(cam.matrixWorldInverse)
  if(out.z>=-.3)return false
  out.applyMatrix4(cam.projectionMatrix)
  return Math.abs(out.x)<1&&Math.abs(out.y)<1&&clearPath(world,cam.position,point)
}

export function projectNape(world,cam,t,out){
  return projectMark(world,cam,t.marks.at(-1),out)
}

// Slide along facades. Elevated spans only block giants too tall to fit below them.
function move(t,dx,dz,world,others){
  const p=t.pos,r=t.radius
  const walls=world.around(p.x,p.z,r+1)
  for(const axis of ['x','z']){
    const other=axis==='x'?'z':'x'
    const delta=axis==='x'?dx:dz
    let next=p[axis]+delta
    for(const b of walls){
      if(b.bottom>t.height||p[other]<=b[other+'0']-r||p[other]>=b[other+'1']+r)continue
      // If the body already overlaps the clearance margin, allow it to
      // slide out or back away, but never advance through the wall.
      if(delta>0&&p[axis]<=b[axis+'0'])next=Math.min(next,Math.max(p[axis],b[axis+'0']-r))
      if(delta<0&&p[axis]>=b[axis+'1'])next=Math.max(next,Math.min(p[axis],b[axis+'1']+r))
    }
    for(const o of others){
      if(o===t||!o.hp)continue
      const gap=(t.radius+o.radius)**2-(p[other]-o.pos[other])**2
      if(gap>0&&Math.abs(next-o.pos[axis])<Math.sqrt(gap)&&
        Math.abs(next-o.pos[axis])<Math.abs(p[axis]-o.pos[axis]))next=p[axis]
    }
    // Keep Bastion's arms and eventual fall clear of the perimeter buildings.
    p[axis]=t.boss?clamp(next,t[axis]-10,t[axis]+10):next
  }
}

// Keep a sparse record of corners taken on a chase. Retracing those points lets
// a titan return to its street even if the pilot lost it behind a building.
function walk(t,target,world,others,dt,turnTime=DEFAULT_TURN_TIME){
  const p=t.pos,trail=t.trail
  const hunting=t.chasing||t.memory>0
  if(hunting){
    if(!trail.length||trail.at(-1).distanceToSquared(p)>4)trail.push(p.clone())
  }else{
    while(trail.length&&trail.at(-1).distanceToSquared(p)<.25)trail.pop()
    if(trail.length)target=trail.at(-1)
    else{
      if(Math.hypot(t.x-p.x,(t.returning?t.z:t.end)-p.z)<.6)t.returning=!t.returning
      target=ray.set(t.x,0,t.returning?t.z:t.end)
    }
  }
  const dx=target.x-p.x,dz=target.z-p.z,dist=Math.hypot(dx,dz)
  const gap=t.chasing||t.attack?attackRange(t,target)-.1:0
  // Turn along the shortest arc at a fixed angular speed. Wait for the
  // feet to face the chase before accelerating, so a pass buys real time.
  const angle=Math.atan2(dx,dz)-t.yaw,limit=Math.PI*dt*t.mobility/(turnTime*(t.boss?3:1))
  const turn=dist>.1?Math.atan2(Math.sin(angle),Math.cos(angle)):0
  const rotation=clamp(turn,-limit,limit)
  t.yaw+=rotation
  t.lookYaw=damp(t.lookYaw,clamp(turn,-.63,.63),6,dt)
  const facing=(dx*Math.sin(t.yaw)+dz*Math.cos(t.yaw))/Math.max(.001,dist)
  const advance=Math.min(Math.max(0,dist-gap),dt*(hunting?t.run:t.run*.145)*t.mobility*clamp((facing-.5)*2))
  const x=p.x,z=p.z
  if(advance>0)move(t,dx*advance/dist,dz*advance/dist,world,others)
  t.velocity.set((p.x-x)/dt,0,(p.z-z)/dt)
  const travel=Math.hypot(p.x-x,p.z-z)
  t.speed=damp(t.speed,travel/dt,12,dt)
  // Take short steps while pivoting in place, then blend into the run.
  t.pivot=damp(t.pivot,clamp(Math.abs(rotation)/dt)*(1-clamp(t.speed/2)),16,dt)
  t.stride+=travel*2*Math.PI/(t.height*.1*strideLength(t))+dt*t.pivot*(t.boss?2:7)
}

// Lead lateral flight briefly. Limit the offset so the Titan still closes
// directly on a pilot who suddenly reverses or passes overhead.
function intercept(t,p,velocity){
  const distance=Math.hypot(p.x-t.pos.x,p.z-t.pos.z)
  const seconds=clamp((distance-4)/t.run,0,.33)
  lead.copy(velocity).setY(0).multiplyScalar(seconds).clampLength(0,distance*.4)
  return lead.add(p)
}

function attackRange(t,p){
  // A giant crouching to grab a pilot on the street needs to step in closer.
  return Math.min(t.radius+1,3.75+p.y*.1)
}

// The vulnerable point and its outward normal follow the posed neck.
// Reject cuts from inside the chest or above/below the neck, even when
// the blade could reach the other side of a smaller Titan.
const delta=v()
function cutDistance(mark,p){
  if(!exposed(mark))return Infinity
  if(mark.part!=='nape')return Math.max(0,p.distanceTo(mark.point)-mark.radius)
  const {t}=mark
  const {nape,back,up}=t.body
  delta.subVectors(p,nape)
  const distance=delta.length()
  if(distance>REACH||Math.abs(delta.dot(up))>Math.min(1.55,t.height*.1)||
      delta.dot(back)<distance*.2-.16)return Infinity
  return distance
}

export class Combat {
  // Keep the rotation across restarts, even when the same patrol catches you.
  nextFinish=0
  body=v()
  eye=v()
  closest=v()
  relative=v()
  future=v()
  screen=v()
  constructor(roster=patrols,evacuation=null){
    this.evacuation=evacuation
    this.reset(roster)
  }
  reset(roster=this.roster){
    this.evacuation?.reset()
    this.roster=roster
    this.titans=this.roster.map(titan)
    this.time=0
    this.defeated=false
    this.capture=null
    this.slash=null
    this.dash=null
    this.nextCut=0
    this.promptMark=null
    this.queued=false
    this.delay=this.hitPause=0
  }

  get prompt(){return this.promptMark?.t??null}
  get over(){return this.defeated&&(!this.capture||this.capture.done)}

  // Brake over the last 22 metres, then ease out through the blade arc.
  // Derive the clock from the live attack so an interruption clears it immediately.
  get timeScale(){
    if(this.dash?.slow)return .22+.46*smooth(this.dash.remaining/22)
    if(this.slash?.slow)return .22+.78*smooth(this.slash.hitAge/.18)
    return 1
  }

  aimMark(f,attack=false){
    const {camera,world,grappleRange}=f
    if(!camera)return null
    // The F key can arrive between frames, after the last grapple scan.
    const origin=attack?f.rigPosition(this.closest):f.origin
    const screen=this.screen
    let target=null,best=Infinity,nearest=Infinity
    for(const t of this.titans)for(const mark of t.marks){
      if(!projectMark(world,camera,mark,screen))continue
      // Hooks use the middle fifth of each axis. A strike requires the
      // center sight's enlarged target, with equal horizontal/vertical tolerances.
      const score=(screen.x*camera.aspect)**2+screen.y**2
      if(attack?score>(2*STRIKE_RADIUS)**2+1e-12:
        Math.max(Math.abs(screen.x),Math.abs(screen.y))>.2+1e-9)continue
      const {point}=mark
      const distance=origin.distanceTo(point)
      if(mark.radius&&!visibleJoint(origin,mark))continue
      if(attack){
        if(!mark.radius&&delta.subVectors(origin,point).dot(t.body.back)<=0)continue
        if(!f.dashClear(origin,point))continue
      }else if(distance>grappleRange||distance<.8)continue
      if(!clearPath(world,origin,point))continue
      if(score<best||(score===best&&distance<nearest)){
        target=mark
        best=score
        nearest=distance
      }
    }
    return target
  }

  attackMark(f){
    if(!f.settings.titans||!f.canStrike||this.dash||this.delay||this.defeated)return null
    return this.aimMark(f,true)
  }

  // Callers interested only in the Titan can still query it without
  // keeping a reference to a particular moving joint.
  attackTarget(f){return this.attackMark(f)?.t??null}
  aimNape(f,attack=false){
    const mark=this.aimMark(f,attack)
    return mark?.part==='nape'?mark.t:null
  }

  // Called only on a fresh key press. A late tap can start one follow-up.
  pressSlash(f){
    if(!f.settings.titans||this.defeated||this.dash)return
    if(this.delay>0){
      if(this.delay<=BUFFER)this.queued=true
      return
    }
    const mark=this.attackMark(f)
    if(mark){
      const direction=mark.point.clone().sub(f.rigPosition(f.origin)).normalize()
      const remaining=Math.max(0,f.origin.distanceTo(mark.point)-CUT_GAP-mark.radius)
      this.dash={t:mark.t,mark,direction,style:this.nextCut++%3,age:0,remaining,slow:f.settings.bulletTime!==false}
      this.slash=this.promptMark=null
      f.beginDash(direction,DASH_SPEED,remaining/DASH_SPEED)
      return
    }
    this.swing(f,this.nextCut++%3)
  }

  swing(f,style){
    this.slash={t:null,point:null,direction:f.look.clone(),age:0,style}
    this.delay=RECOVERY
    this.promptMark=null
    f.sound.event('slash',0,this.slash.style)
  }

  // Advance after the new pose is available. Each tick heads directly for
  // the selected moving hinge or neck, independent of camera input or old velocity.
  advanceDash(f,dt){
    const dash=this.dash,{t,mark,direction,style}=dash
    const {point,radius}=mark,{back,up}=t.body,p=this.body
    dash.age+=dt
    if(!exposed(mark)||dash.age>1||!clearPath(f.world,p,point)||!f.dashClear(p,point)||
      (radius&&!visibleJoint(p,mark))){
      this.dash=null
      f.endDash()
      return
    }
    // Leave room for the blade. A steep approach must finish within the
    // smaller Titan's vertical hit box. Compensate for a turning shoulder.
    const offset=this.relative.subVectors(p,point).clampLength(0,CUT_GAP+radius)
    if(radius){
      // Approach the side of the band. Heading straight down a thigh or
      // up a forearm would leave the pilot inside the still-living limb.
      const axis=this.future
      for(const bone of [mark.node.parent,mark.node]){
        axis.set(0,bone===mark.node?-1:1,0).transformDirection(bone.matrixWorld)
        if(offset.dot(axis)<=offset.length()*.4)continue
        offset.addScaledVector(axis,-offset.dot(axis))
        if(offset.lengthSq()<1e-6)offset.copy(back)
        offset.setLength(CUT_GAP+radius)
      }
    }else{
      const height=Math.abs(offset.dot(up)),limit=Math.min(1.5,t.height*.095)
      if(height>limit)offset.multiplyScalar(limit/height)
      offset.addScaledVector(back,Math.max(0,.36-offset.dot(back)))
    }
    direction.copy(point).add(offset).sub(p)
    const distance=direction.length(),travel=DASH_SPEED*dt
    if(distance>1e-6){
      direction.normalize()
      if(!f.moveDash(direction,Math.min(distance,travel),dt)){
        this.dash=null
        f.endDash()
        return
      }
      p.copy(f.origin)
    }
    if(distance>travel){
      dash.remaining=distance-travel
      return
    }
    this.dash=null
    f.endDash()
    if(cutDistance(mark,p)>REACH||!clearPath(f.world,p,point))return
    this.swing(f,style)
    this.slash.boosted=true
    this.slash.slow=dash.slow
    this.strike(f,mark)
    if(!t.hp){
      // Carry the rush through the nape at flight speed, including the
      // approach pitch. The blade style only changes the sweep of the sword.
      f.velocity.copy(this.slash.direction).multiplyScalar(EXIT_SPEED)
      return
    }
    // Bastion is still alive after a band cut. Clear the moving limb.
    cutAcross(this.slash.direction,style,f.velocity).setY(0).normalize().multiplyScalar(7)
    const away=this.relative.copy(back).setY(0).normalize()
    if(away.dot(this.slash.normal)<0)away.negate()
    f.velocity.addScaledVector(away,17).addScaledVector(this.slash.normal,5).y+=10
  }

  strike(f,mark){
    if(!exposed(mark))return
    const {t,point,node,radius}=mark
    const cut=this.slash
    cut.t=t
    cut.mark=mark
    cut.normal=radius?this.body.clone().sub(point).normalize():t.body.back.clone()
    if(!cut.normal.lengthSq())cut.normal.copy(t.body.back)
    cut.point=point.clone().addScaledVector(cut.normal,radius)
    cut.local=node.worldToLocal(cut.point.clone().addScaledVector(cut.normal,.04))
    cut.hitAge=0
    if(f.settings.motion)this.hitPause=.05
    t.hp--
    t.flash=.24
    t.attack=null
    cut.direction.subVectors(cut.point,this.body).normalize()
    if(!cut.direction.lengthSq())cut.direction.copy(f.forward)
    f.sound.event('strike',Math.sign(cut.direction.dot(f.right)),cut.style)
    if(radius){
      mark.cut=true
      mark.cutAt=this.time
      mark.trim.setHex(0x861b22)
      if(mark.part==='knee')t.mobility-=.5
      t.cooldown=1.25
      return
    }
    t.body.startFall(t,f.world)
    t.chasing=false
    t.speed=t.pivot=t.memory=0
    t.velocity.set(0,0,0)
    for(const h of f.hooks)if(h.active&&h.object===t)f.detach(h,true)
    f.sound.event('fall',0,1,t)
  }

  grabOnContact(f,t,p){
    // Contact interrupts even a sweep, cooldown or stagger. Prefer the
    // nearer arm, using the other one if that elbow has been cut.
    const side=Math.sign((p.x-t.pos.x)*Math.cos(t.yaw)-(p.z-t.pos.z)*Math.sin(t.yaw))||t.hand
    const arm=t.body.limbs.find(l=>l.s===side)
    t.hand=arm.elbowMark?.cut?-side:side
    t.attack={type:'grab',aim:p.clone(),age:.4,windup:.4,recovery:.21,resolved:true,contact:true}
    this.startCapture(f,t,p)
  }

  startCapture(f,t,p){
    this.defeated=true
    const finish=t.attack.type==='bite'?'bite':['crush','throw','bite'][this.nextFinish++%3]
    this.capture=new Capture(t,p,finish,this.time,f.world)
    this.queued=false
    this.promptMark=this.dash=this.slash=null
    this.hitPause=0
    for(const h of f.hooks)f.detach(h,true)
    f.flow.reset()
    f.leap.reset()
    f.trick=null
    f.boosting=f.diving=false
    f.coyote=f.jump=f.slideBrake=0
    f.velocity.set(0,0,0)
    f.keys.clear()
    f.sound.event(t.attack.type)
  }

  resolveAttack(f,t,dt){
    const a=t.attack
    a.age+=dt
    // Close the distance while winding up, then commit to the aim point.
    // Clearing the path of the lunge still lets a well-timed boost evade it.
    if(a.age<a.windup){
      if(t.chasing&&a.age<a.windup*.45)a.aim.copy(this.body)
      walk(t,a.aim,f.world,this.titans,dt,f.settings.turnTime)
      return
    }
    t.velocity.set(0,0,0)
    t.speed=damp(t.speed,0,18,dt)
    t.pivot=damp(t.pivot,0,16,dt)
    const bite=a.type==='bite'
    if(!a.resolved){
      a.resolved=true
      const p=this.body
      if(a.aim.distanceTo(p)<(bite?3:2.9)&&
          p.y<t.height+2.75&&Math.hypot(p.x-t.pos.x,p.z-t.pos.z)<attackRange(t,p)+1.75&&
          t.chasing&&clearPath(f.world,this.closest.copy(t.pos).setY(p.y),p)){
        this.startCapture(f,t,p)
        return
      }
    }
    if(a.age>a.windup+a.recovery){
      t.attack=null
      t.cooldown=t.boss?1.5:.42
    }
  }

  step(f,dt){
    if(!f.settings.titans||this.defeated)return
    this.time+=dt
    this.evacuation?.step(dt)
    this.delay=Math.max(0,this.delay-dt)
    if(this.slash){
      this.slash.age+=dt
      if(this.slash.t)this.slash.hitAge+=dt
      if(this.slash.age>.85)this.slash=null
    }
    if(this.queued&&!this.delay){
      this.queued=false
      // A buffered free swing must never turn into a dash after the tap.
      this.swing(f,this.nextCut++%3)
    }
    const p=f.rigPosition(this.body)
    for(const t of this.titans){
      t.flash=Math.max(0,t.flash-dt)
      if(!t.hp){
        if(t.fall<1){
          const previous=t.fall
          t.fall=Math.min(1,previous+dt/(t.boss?3.8:FALL_TIME))
          t.body.collapse(t)
          if(previous<LANDING&&t.fall>=LANDING)f.sound.event('thud',0,1,t)
        }
        continue
      }
      if(t.boss)t.bend=damp(t.bend,(1-t.mobility)*.72,2.5,dt)
      t.cooldown=Math.max(0,t.cooldown-dt)
      const eye=this.eye.copy(t.pos).setY(t.height*.92)
      t.chasing=eye.distanceToSquared(p)<=SIGHT*SIGHT&&clearPath(f.world,eye,p)
      if(t.chasing){
        t.lastSeen.copy(p)
        t.memory=MEMORY
      }else t.memory=Math.max(0,t.memory-dt)
      if(this.evacuation&&!t.attack&&this.time>=t.scanAt){
        t.scanAt=this.time+.12
        this.evacuation.consider(t,f.world,p)
      }
      if(t.attack?.victim){
        const hits=this.evacuation.hit
        this.evacuation.sweep(t,f.world,dt)
        if(this.evacuation.hit>hits)f.sound?.event('crowd',0,1,t)
        continue
      }
      if(t.attack){
        this.resolveAttack(f,t,dt)
        if(this.defeated)return
        continue
      }
      const target=t.chasing?intercept(t,p,f.velocity):t.lastSeen
      walk(t,target,f.world,this.titans,dt,f.settings.turnTime)
      if(!t.chasing||t.cooldown||p.y>t.height+2.5)continue
      const dx=p.x-t.pos.x,dz=p.z-t.pos.z,dist=Math.hypot(dx,dz)
      const facing=dx*Math.sin(t.yaw)+dz*Math.cos(t.yaw)
      const bite=p.y>t.height*.73&&p.y<t.height*.98
      if(dist<=attackRange(t,p)+(bite?1.65:2.45)&&facing>=.98*dist){
        let hand=-t.hand
        if(t.boss&&!bite){
          const arms=t.body.limbs.filter(limb=>!limb.elbowMark.cut)
          if(!arms.length)continue
          if(arms.length===1)hand=arms[0].s
        }
        t.hand=hand
        const pace=t.boss?3:1
        t.attack={type:bite?'bite':'grab',aim:p.clone(),age:0,windup:(bite?.30:.40)*pace,recovery:.21*pace}
        f.sound.event('warning',Math.sign(ray.subVectors(t.pos,p).dot(f.right)),1,t)
      }
    }
    for(const t of this.titans)if(t.hp)t.body.pose(t,p,this.time)
    for(const h of f.hooks)if(h.caught&&h.node)h.follow()
    this.promptMark=null
    if(this.dash)return this.advanceDash(f,dt)
    const active=this.slash&&!this.slash.t&&this.slash.age<=ACTIVE
    if(!active&&this.delay)return
    // Check contact on every physics tick of the swing. This also gives a
    // short pass at full grapple speed a chance to connect between frames.
    let nearest=null,best=REACH
    for(const t of this.titans)for(const mark of t.marks){
      const gap=cutDistance(mark,p)
      if(gap>best||!clearPath(f.world,p,mark.point))continue
      best=gap
      nearest=mark
    }
    if(active){
      if(nearest)this.strike(f,nearest)
      return
    }
    if(nearest){
      this.promptMark=nearest
      return
    }
    // Preview a pass during the next swing. Only real contact above can deal damage.
    for(const t of this.titans)for(const mark of t.marks){
      if(!t.chasing||!exposed(mark)||(!mark.radius&&delta.subVectors(p,mark.point).dot(t.body.back)<=0))continue
      this.relative.subVectors(f.velocity,t.velocity)
      for(let i=1;i<=4;i++){
        this.future.copy(p).addScaledVector(this.relative,ACTIVE*i/4)
        if(cutDistance(mark,this.future)<=REACH&&clearPath(f.world,p,mark.point)){
          this.promptMark=mark
          return
        }
      }
    }
  }
}

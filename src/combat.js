import {clamp,damp,v} from './math.js'
import {TitanBody,LANDING} from './titans.js'

export const DEFAULT_TURN_TIME=4
export const SIGHT=80, HEALTH=1, HEARTS=4, CUT_TIME=.36
// Radius as a fraction of viewport height. The HUD draws this exact circle.
export const ATTACK_RADIUS=.0225
const DASH_SPEED=128, CUT_GAP=2.1
const FALL_TIME=1.85
const REACH=2.65, ACTIVE=.20, RECOVERY=.44, BUFFER=.10
const THROW_PROTECTION=.85, STUN=.18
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
function titan(spec,index){
  const t={...spec,body:new TitanBody(spec.kind),pos:v(spec.x,0,spec.z),radius:spec.height*.16,hp:HEALTH,
    yaw:0,stride:index*1.7,speed:0,pivot:0,returning:false,
    chasing:false,memory:0,lastSeen:v(),velocity:v(),trail:[],attack:null,cooldown:0,flash:0,fall:0,hand:1}
  t.body.pose(t,t.pos,0)
  return t
}

const ray=v(),rayUp=v(0,1,0),lead=v()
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

// The HUD and both reels use the same visible point in normalized screen
// coordinates (-1 to 1), including the chase camera's zoom, offset and roll.
export function projectNape(world,cam,t,out){
  if(!t.hp)return false
  const {nape,back}=t.body
  out.subVectors(cam.position,nape)
  if(out.lengthSq()>=SIGHT*SIGHT||out.dot(back)<=0)return false
  out.copy(nape).applyMatrix4(cam.matrixWorldInverse)
  if(out.z>=-.3)return false
  out.applyMatrix4(cam.projectionMatrix)
  return Math.abs(out.x)<1&&Math.abs(out.y)<1&&clearPath(world,cam.position,nape)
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
    p[axis]=next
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
  const angle=Math.atan2(dx,dz)-t.yaw,limit=Math.PI*dt/turnTime
  const rotation=dist>.1?clamp(Math.atan2(Math.sin(angle),Math.cos(angle)),-limit,limit):0
  t.yaw+=rotation
  const facing=(dx*Math.sin(t.yaw)+dz*Math.cos(t.yaw))/Math.max(.001,dist)
  const advance=Math.min(Math.max(0,dist-gap),dt*(hunting?t.run:t.run*.145)*clamp((facing-.5)*2))
  const x=p.x,z=p.z
  if(advance>0)move(t,dx*advance/dist,dz*advance/dist,world,others)
  t.velocity.set((p.x-x)/dt,0,(p.z-z)/dt)
  const travel=Math.hypot(p.x-x,p.z-z)
  t.speed=damp(t.speed,travel/dt,12,dt)
  // Take short steps while pivoting in place, then blend into the run.
  t.pivot=damp(t.pivot,clamp(Math.abs(rotation)/dt)*(1-clamp(t.speed/2)),16,dt)
  t.stride+=travel*2*Math.PI/(t.height*(hunting?1.04:.74))+dt*t.pivot*7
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
function napeDistance(t,p){
  const {nape,back,up}=t.body
  delta.subVectors(p,nape)
  const distance=delta.length()
  if(distance>REACH||Math.abs(delta.dot(up))>Math.min(1.55,t.height*.1)||
      delta.dot(back)<distance*.2-.16)return Infinity
  return distance
}

export class Combat {
  body=v()
  eye=v()
  closest=v()
  relative=v()
  future=v()
  screen=v()
  constructor(roster=patrols){
    this.roster=roster
    this.reset()
  }
  reset(){
    this.titans=this.roster.map(titan)
    this.time=0
    this.hearts=HEARTS
    this.slash=null
    this.dash=null
    this.nextCut=0
    this.captive=this.prompt=null
    this.queued=false
    this.invulnerable=this.delay=this.impact=this.hitPause=0
  }
  get defeated(){return this.hearts===0}
  get stunned(){return this.captive!==null||this.invulnerable>THROW_PROTECTION-STUN}

  aimNape(f,attack=false){
    const {camera,world,grappleRange}=f
    if(!camera)return null
    // The F key can arrive between frames, after the last grapple scan.
    const origin=attack?f.rigPosition(this.closest):f.origin
    const screen=this.screen
    let target=null,best=Infinity,nearest=Infinity
    for(const t of this.titans){
      if(!projectNape(world,camera,t,screen))continue
      // Hooks use the middle fifth of each axis. A strike requires the
      // actual center sight, with equal tolerances in horizontal/vertical pixels.
      const score=(screen.x*camera.aspect)**2+screen.y**2
      if(attack?score>(2*ATTACK_RADIUS)**2+1e-12:
        Math.max(Math.abs(screen.x),Math.abs(screen.y))>.2+1e-9)continue
      const {nape,back}=t.body
      const distance=origin.distanceTo(nape)
      if(attack){
        if(delta.subVectors(origin,nape).dot(back)<=0||!f.dashClear(origin,nape))continue
      }else if(distance>grappleRange||distance<.8)continue
      if(!clearPath(world,origin,nape))continue
      if(score<best||(score===best&&distance<nearest)){
        target=t
        best=score
        nearest=distance
      }
    }
    return target
  }

  attackTarget(f){
    if(!f.settings.titans||this.dash||this.delay||this.defeated||this.stunned)return null
    return this.aimNape(f,true)
  }

  // Called only on a fresh key press. A late tap can start one follow-up.
  pressSlash(f){
    if(!f.settings.titans||this.defeated||this.stunned||this.dash)return
    if(this.delay>0){
      if(this.delay<=BUFFER)this.queued=true
      return
    }
    const target=this.attackTarget(f)
    if(target){
      const direction=target.body.nape.clone().sub(f.rigPosition(f.origin)).normalize()
      this.dash={t:target,direction,style:this.nextCut++%3,age:0}
      this.slash=this.prompt=null
      f.beginDash(direction,DASH_SPEED,f.origin.distanceTo(target.body.nape)/DASH_SPEED)
      return
    }
    this.swing(f,this.nextCut++%3)
  }

  swing(f,style){
    this.slash={t:null,point:null,direction:f.look.clone(),age:0,style}
    this.delay=RECOVERY
    this.prompt=null
    f.sound.event('slash',0,this.slash.style)
  }

  // Advance after the new pose is available. Each tick heads directly for
  // the same Titan's moving neck, independent of camera input or old velocity.
  advanceDash(f,dt){
    const dash=this.dash,{t,direction,style}=dash
    const {nape,back,up}=t.body,p=this.body
    dash.age+=dt
    if(!t.hp||dash.age>1||!clearPath(f.world,p,nape)||!f.dashClear(p,nape)){
      this.dash=null
      f.endDash()
      return
    }
    // Leave room for the blade. A steep approach must finish within the
    // smaller Titan's vertical hit box. Compensate for a turning shoulder.
    const offset=this.relative.subVectors(p,nape)
    offset.clampLength(0,CUT_GAP)
    const height=Math.abs(offset.dot(up)),limit=Math.min(1.5,t.height*.095)
    if(height>limit)offset.multiplyScalar(limit/height)
    offset.addScaledVector(back,Math.max(0,.36-offset.dot(back)))
    direction.copy(nape).add(offset).sub(p)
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
    if(distance>travel)return
    this.dash=null
    f.endDash()
    if(napeDistance(t,p)>REACH||!clearPath(f.world,p,nape))return
    this.swing(f,style)
    this.slash.boosted=true
    this.strike(f,t)
    // Carry the follow-through sideways and up, clear of the falling body.
    cutAcross(this.slash.direction,style,f.velocity).setY(0).normalize().multiplyScalar(11)
    f.velocity.addScaledVector(back,5).y+=7
  }

  strike(f,t){
    const cut=this.slash
    cut.t=t
    cut.point=t.body.nape.clone()
    cut.local=t.body.neck.worldToLocal(cut.point.clone().addScaledVector(t.body.back,.04))
    cut.hitAge=0
    if(f.settings.motion)this.hitPause=.05
    t.hp=0
    t.flash=.24
    t.body.startFall(t,f.world)
    t.attack=null
    t.chasing=false
    t.speed=t.pivot=t.memory=0
    t.velocity.set(0,0,0)
    for(const h of f.hooks)if(h.active&&h.object===t)f.detach(h,true)
    cut.direction.subVectors(cut.point,this.body).normalize()
    if(!cut.direction.lengthSq())cut.direction.copy(f.forward)
    f.sound.event('strike',Math.sign(cut.direction.dot(f.right)),cut.style)
    f.sound.event('fall')
  }

  repel(f,t,bite){
    const a=ray.subVectors(f.pos,t.pos).setY(0)
    if(a.lengthSq()<.01)a.set(Math.sin(t.yaw),0,Math.cos(t.yaw))
    a.normalize()
    f.velocity.copy(a).multiplyScalar(bite?24:18).setY(bite?12:16)
    f.grounded=false
    this.invulnerable=THROW_PROTECTION
    this.captive=null
    f.sound.event('repel')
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
      if(!this.captive&&!this.invulnerable&&a.aim.distanceTo(p)<(bite?3:2.9)&&
          p.y<t.height+2.75&&Math.hypot(p.x-t.pos.x,p.z-t.pos.z)<attackRange(t,p)+1.75&&
          t.chasing&&clearPath(f.world,this.closest.copy(t.pos).setY(p.y),p)){
        // Damage lands when the hand closes or the bite connects. A throw
        // only changes velocity, even if the hand held on for many ticks.
        this.hearts=Math.max(0,this.hearts-(bite?2:1))
        this.impact=.38
        this.queued=false
        this.dash=null
        if(this.slash&&!this.slash.t)this.slash=null
        for(const h of f.hooks)f.detach(h,true)
        f.flow.reset()
        f.leap.reset()
        f.boosting=f.diving=f.grounded=false
        f.coyote=f.jump=f.slideBrake=0
        if(this.defeated){
          this.prompt=null
          f.velocity.set(0,0,0)
          f.keys.clear()
          f.sound.event(bite?'repel':'grab')
          return
        }
        if(bite)this.repel(f,t,true)
        else{
          a.held=true
          this.captive=t
          a.aim.copy(p)
          f.velocity.set(0,0,0)
          f.sound.event('grab')
        }
      }
    }
    if(this.captive===t){
      // The hand closes in place, then lifts the pilot before the toss.
      const head=ray.copy(f.pos).setY(f.pos.y+1.8)
      const lift=dt*4
      if(f.world.cast(head,rayUp,lift,null,.15)===lift)f.pos.y+=lift
      f.basis()
      a.aim.copy(f.origin)
      f.jump=0
      if(a.age>=a.windup+.38)this.repel(f,t,false)
    }
    if(a.age>a.windup+(a.held?.59:.21)){
      t.attack=null
      t.cooldown=.42
    }
  }

  step(f,dt){
    if(!f.settings.titans||this.defeated)return
    this.time+=dt
    this.delay=Math.max(0,this.delay-dt)
    this.impact=Math.max(0,this.impact-dt)
    this.invulnerable=Math.max(0,this.invulnerable-dt)
    if(this.slash){
      this.slash.age+=dt
      if(this.slash.t)this.slash.hitAge+=dt
      if(this.slash.age>.85)this.slash=null
    }
    if(this.queued&&!this.delay){
      this.queued=false
      // A buffered free swing must never turn into a dash after the tap.
      if(!this.stunned)this.swing(f,this.nextCut++%3)
    }
    const p=f.rigPosition(this.body)
    for(const t of this.titans){
      t.flash=Math.max(0,t.flash-dt)
      if(!t.hp){
        if(t.fall<1){
          const previous=t.fall
          t.fall=Math.min(1,previous+dt/FALL_TIME)
          t.body.collapse(t)
          if(previous<LANDING&&t.fall>=LANDING)f.sound.event('thud')
        }
        continue
      }
      t.cooldown=Math.max(0,t.cooldown-dt)
      const eye=this.eye.copy(t.pos).setY(t.height*.92)
      t.chasing=eye.distanceToSquared(p)<=SIGHT*SIGHT&&clearPath(f.world,eye,p)
      if(t.chasing){
        t.lastSeen.copy(p)
        t.memory=MEMORY
      }else t.memory=Math.max(0,t.memory-dt)
      if(t.attack){
        this.resolveAttack(f,t,dt)
        if(this.defeated)return
        continue
      }
      const target=t.chasing?intercept(t,p,f.velocity):t.lastSeen
      walk(t,target,f.world,this.titans,dt,f.settings.turnTime)
      if(!t.chasing||this.captive||this.invulnerable||t.cooldown||p.y>t.height+2.5)continue
      const dx=p.x-t.pos.x,dz=p.z-t.pos.z,dist=Math.hypot(dx,dz)
      const facing=dx*Math.sin(t.yaw)+dz*Math.cos(t.yaw)
      const bite=p.y>t.height*.73&&p.y<t.height*.98
      if(dist<=attackRange(t,p)+(bite?1.65:2.45)&&facing>=.98*dist){
        t.hand*=-1
        t.attack={type:bite?'bite':'grab',aim:p.clone(),age:0,windup:bite?.30:.40}
        f.sound.event('warning',Math.sign(ray.subVectors(t.pos,p).dot(f.right)))
      }
    }
    for(const t of this.titans)if(t.hp)t.body.pose(t,p,this.time)
    for(const h of f.hooks)if(h.caught&&h.node)h.follow()
    this.prompt=null
    if(this.stunned)return
    if(this.dash)return this.advanceDash(f,dt)
    const active=this.slash&&!this.slash.t&&this.slash.age<=ACTIVE
    if(!active&&this.delay)return
    // Check contact on every physics tick of the swing. This also gives a
    // short pass at full grapple speed a chance to connect between frames.
    let nearest=null,best=REACH
    for(const t of this.titans){
      if(!t.hp)continue
      const gap=napeDistance(t,p)
      if(gap>best||!clearPath(f.world,p,t.body.nape))continue
      best=gap
      nearest=t
    }
    if(active){
      if(nearest)this.strike(f,nearest)
      return
    }
    this.prompt=nearest
    if(nearest)return
    // Preview a pass during the next swing. Only real contact above can deal damage.
    for(const t of this.titans){
      if(!t.hp||!t.chasing)continue
      this.relative.subVectors(f.velocity,t.velocity)
      for(let i=1;i<=4;i++){
        this.future.copy(p).addScaledVector(this.relative,ACTIVE*i/4)
        if(napeDistance(t,this.future)<=REACH&&clearPath(f.world,p,t.body.nape)){
          this.prompt=t
          return
        }
      }
    }
  }
}

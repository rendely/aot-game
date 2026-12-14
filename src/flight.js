import { v, clamp, damp } from './math.js'
import { LIMIT, roofAt, spawn } from './world.js'

const RANGE=86, RADIUS=.42
const makeHook = side => ({
  side, active:false, held:false, blocked:false, age:0, cooldown:0,
  target:null, point:v(), preview:v(), dir:v(), length:0, hit:{}, last:null
})

export class Flight {
  pos=spawn.clone()
  velocity=v()
  origin=v()
  sight=v()
  forward=v()
  right=v()
  look=v()
  ray=v()
  intent=v()
  pull=v()
  previous=v()
  hooks=[makeHook(-1),makeHook(1)]
  keys=new Set()

  constructor(world,settings,sound){
    this.world=world
    this.settings=settings
    this.sound=sound
    this.reset()
  }
  reset(){
    this.pos.copy(spawn)
    this.velocity.set(0,0,0)
    this.keys.clear()
    this.yaw=0
    this.pitch=-.085
    this.grounded=true
    this.coyote=.1
    this.jump=0
    this.boosting=false
    this.landing=0
    this.bank=0
    this.runCycle=0
    this.nearWall=0
    this.aimTimer=0
    for(const h of this.hooks) Object.assign(h,{active:false,held:false,blocked:false,target:null,age:0,cooldown:0,last:null})
    this.basis()
  }

  basis(){
    this.forward.set(-Math.sin(this.yaw),0,-Math.cos(this.yaw))
    this.right.set(-this.forward.z,0,this.forward.x)
    this.look.copy(this.forward).multiplyScalar(Math.cos(this.pitch))
    this.look.y=Math.sin(this.pitch)
    this.origin.copy(this.pos).y+=1.05
  }

  // Each reel searches its own fan. Score actual surface hits by angle,
  // useful cable length, and height. Favor the eaves over the ground floor.
  acquire(h) {
    const {world,origin,ray,forward,right,pitch}=this
    h.target=null
    if(!this.settings.assist){
      // In manual mode the camera's center ray selects the exact point.
      // Only accept it if the line from the rig also clears the roof edge.
      this.sight.copy(this.pos).y+=2.29-(this.settings.motion?this.landing*.26:0)
      const t=world.cast(this.sight,this.look,RANGE,h.hit)
      if(!h.hit.object||t<2.5)return
      h.preview.copy(this.sight).addScaledVector(this.look,t)
      ray.subVectors(h.preview,origin)
      const distance=ray.length()
      if(distance<=RANGE&&world.cast(origin,ray.normalize(),distance)>=distance-.08)h.target=h.hit.object
      return
    }
    const aim=clamp(pitch+.075,-1.22,1.34)
    const groundLift=clamp((12-origin.y)/12)*.26
    let best=Infinity
    for(const turn of [.32,.18,.51,.06,.75,1.05,0,-.18]){
      const a=turn*h.side
      const dx=forward.x*Math.cos(a)+right.x*Math.sin(a)
      const dz=forward.z*Math.cos(a)+right.z*Math.sin(a)
      for(const angle of [aim+groundLift+.13,aim,aim+.38,.02,-.23,-.52,-.87,.83]){
        const elev=clamp(angle,-1.25,1.38)
        ray.set(dx*Math.cos(elev),Math.sin(elev),dz*Math.cos(elev))
        const distance=world.cast(origin,ray,RANGE,h.hit)
        const b=h.hit.object
        if(!b||distance<5.2) continue
        const x=origin.x+ray.x*distance, z=origin.z+ray.z*distance
        const y=origin.y+ray.y*distance, top=roofAt(b,x,z)
        const flat=distance*Math.cos(elev)
        // Raising a hit on a vertical face keeps it visible and favors high anchors.
        const height=clamp(origin.y+flat*Math.tan(clamp(aim+groundLift+.19,-1.24,1.28)), y, top-.04)
        const dy=height-origin.y
        const len=Math.hypot(flat,dy)
        if(len>RANGE||height<.6) continue
        const pitchError=Math.atan2(dy,flat)-aim-groundLift-.16
        let cost=Math.abs(turn-.32)*1.28+Math.abs(pitchError)*1.65+Math.abs(len-39)*.009
        if(len<18) cost+=(18-len)*.079
        if(turn<0) cost+=.75
        if(b===h.last&&h.cooldown>-.24) cost+=.95
        if(dy<0&&pitch>-.35) cost+=Math.min(.45,-dy*.026)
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
      h.last=h.object
      h.active=false
      h.cooldown=automatic?.055:0
      h.blocked=automatic&&!this.settings.chain
      h.target=null
      this.sound.event('release',h.side)
    }
    if(!automatic){ h.blocked=false; h.last=null; h.cooldown=0 }
  }

  fire(h){
    h.active=true
    h.age=0
    h.object=h.target
    h.point.copy(h.preview)
    h.length=this.origin.distanceTo(h.point)
    h.travel=clamp(h.length/420,.03,.115)
    this.sound.event('hook',h.side)
    if(this.grounded) {
      this.velocity.y=Math.max(this.velocity.y,8.8)
      this.grounded=false
      this.coyote=0
    }
  }

  // Force along each cable is unilateral. Reeling shortens the available
  // length. The constraint only removes outward radial speed, never tangent.
  cables(dt,climbing,diving){
    const {origin,velocity:vel,forward,settings,hooks}=this
    this.pull.set(0,0,0)
    this.aimTimer-=dt
    const scan=this.aimTimer<=0
    if(scan) this.aimTimer=1/36
    let tension=0
    for(const h of hooks){
      const down=h.side<0?(this.keys.has('Mouse0')||this.keys.has('KeyQ')):(this.keys.has('Mouse2')||this.keys.has('KeyE'))
      const pressed=down&&!h.held
      if(!down&&h.held) this.detach(h)
      h.held=down
      h.cooldown-=dt
      if(!h.active){
        if(scan||pressed) this.acquire(h)
        if(down&&!h.blocked&&h.cooldown<=0&&h.target) this.fire(h)
        if(!h.active) continue
      }
      h.age+=dt
      const dir=h.dir.subVectors(h.point,origin)
      const distance=Math.max(dir.length(),.001)
      dir.multiplyScalar(1/distance)
      const radial=vel.dot(dir)
      const passed=h.age>.21&&dir.dot(forward)<.12&&radial<-2
      const occluded=scan&&this.world.cast(origin,dir,distance)<distance-.32
      if(distance<2.45||distance>RANGE+6||occluded||(settings.chain&&passed)){
        this.detach(h,true)
        continue
      }
      if(h.age<h.travel) continue
      tension++
      const winding=climbing?31:diving?0:11
      h.length=clamp(Math.min(h.length-winding*dt,distance+.22),1.8,RANGE)
      const power=(climbing?64:43)*settings.pull
      const winch=power*clamp(1-Math.max(radial,0)/(climbing?61:49),.12,1)
      const stretch=Math.max(0,distance-h.length)
      const constraint=clamp(stretch*130+Math.max(-radial,0)*7.5,0,210)
      this.pull.addScaledVector(dir,winch+constraint)
    }
    if(tension) vel.addScaledVector(this.pull,dt*(tension===2?.68:1))
    return tension
  }

  step(dt){
    const {velocity:vel,pos,forward,right,keys,intent,settings}=this
    this.basis()
    const strafe=Number(keys.has('KeyD'))-Number(keys.has('KeyA'))
    const throttle=Number(keys.has('KeyW'))-Number(keys.has('KeyS'))
    const boost=keys.has('ShiftLeft')||keys.has('ShiftRight')
    const climb=keys.has('Space')
    const dive=keys.has('KeyC')||keys.has('ControlLeft')||keys.has('ControlRight')
    intent.copy(forward).multiplyScalar(throttle).addScaledVector(right,strafe).normalize()
    this.landing=damp(this.landing,0,10,dt)
    this.nearWall=Math.max(0,this.nearWall-dt)
    this.jump-=dt
    this.coyote-=dt
    if(this.jump>0&&(this.coyote>0||this.nearWall>0)){
      vel.y=this.nearWall?13.5:10.8
      this.jump=this.coyote=this.nearWall=0
      this.grounded=false
      this.sound.event('jump')
    }
    const hooked=this.cables(dt,climb,dive)
    if(boost&&!this.boosting){
      this.sound.event('boost')
      vel.addScaledVector(this.look,5.7*settings.boost)
      vel.y=Math.max(vel.y,this.grounded?10:Math.min(vel.y+3,4))
      this.grounded=false
      this.coyote=0
    }
    this.boosting=boost
    const lateral=vel.dot(right)
    const ahead=vel.dot(forward)
    const speed=Math.hypot(vel.x,vel.z)
    if(this.grounded&&!boost&&!hooked){
      // A fast touchdown skims across a roof. A held direction accelerates
      // to a run from rest and preserves extra speed for the next leap.
      const goal=9.5
      const coast=speed>goal+.5&&throttle>=0
      const pace=coast?Math.max(goal,speed-13*dt):goal
      const k=coast?3.6:14
      if(!coast||intent.lengthSq()){
        vel.x=damp(vel.x,intent.x*pace,k,dt)
        vel.z=damp(vel.z,intent.z*pace,k,dt)
      }else{
        vel.x*=1-1.65*dt
        vel.z*=1-1.65*dt
      }
      this.runCycle+=speed*1.25*dt
    }else{
      const turn=hooked?2.55:boost?2.2:1.28
      // Steer by rotating horizontal momentum. Holding W or using gas
      // bends flight toward the reticle without requiring precise yaw.
      if(speed>2&&(throttle>0||boost||strafe)){
        const desired=Math.atan2(strafe*(hooked?.86:.7),throttle>0||boost?1:.06)
        const heading=Math.atan2(lateral,ahead)
        const diff=Math.atan2(Math.sin(desired-heading),Math.cos(desired-heading))
        const angle=heading+clamp(diff*turn,-turn,turn)*dt
        const side=Math.sin(angle)*speed,front=Math.cos(angle)*speed
        vel.x=forward.x*front+right.x*side
        vel.z=forward.z*front+right.z*side
      }
      if(throttle<0&&ahead>1) {
        vel.x*=Math.exp(-2.85*dt)
        vel.z*=Math.exp(-2.85*dt)
      }
      vel.addScaledVector(intent,(hooked?16:10)*dt)
    }
    vel.y-=24*settings.gravity*dt
    if(hooked&&!dive) {
      // A little powered lift makes low, level anchors useful in alleys.
      vel.y+=dt*(13+clamp(speed*.18,0,7)+(climb?21:0)+clamp(this.look.y*14,-7,10))
      if(vel.y>14&&!climb) vel.y=damp(vel.y,14,.9,dt)
    }
    if(boost){
      vel.addScaledVector(this.look,36*dt*settings.boost)
      vel.y+=dt*((hooked?4:19)+(climb?14:0))
    }
    if(dive) vel.y-=36*dt
    const total=vel.length()
    vel.multiplyScalar(Math.exp(-dt*(.045+total*.0016+Math.max(0,total-49)*.056)))
    vel.clampLength(0,68)
    this.bank=damp(this.bank,clamp(this.pull.dot(right)*.014+strafe*.45-lateral*.022,-1,1),5.5,dt)
    this.previous.copy(pos)
    pos.addScaledVector(vel,dt)
    this.resolve(dt,hooked||boost)
  }

  resolve(dt,powered){
    const {pos:p,previous:old,velocity:u,world}=this
    let floor=0
    const nearby=world.around(p.x,p.z,1)
    for(const b of nearby){
      const x0=b.x0-RADIUS,x1=b.x1+RADIUS,z0=b.z0-RADIUS,z1=b.z1+RADIUS
      if(p.x<=x0||p.x>=x1||p.z<=z0||p.z>=z1) continue
      const x=clamp(p.x,b.x0,b.x1),z=clamp(p.z,b.z0,b.z1)
      const roof=roofAt(b,x,z)
      if(old.y>=roof-.48||p.y>=roof-.12||(powered&&p.y>roof-1.55&&u.y>0)){
        floor=Math.max(floor,roof)
        continue
      }

      // Slide along the face. A direct powered impact redirects a fraction
      // of forward speed upward, allowing a vault or a wall jump.
      const min=Math.min(p.x-x0,x1-p.x,p.z-z0,z1-p.z)
      let impact=0
      if(min===p.x-x0){p.x=x0; impact=u.x; u.x=Math.min(u.x,0)}
      else if(min===x1-p.x){p.x=x1; impact=-u.x; u.x=Math.max(u.x,0)}
      else if(min===p.z-z0){p.z=z0; impact=u.z; u.z=Math.min(u.z,0)}
      else{p.z=z1; impact=-u.z; u.z=Math.max(u.z,0)}
      this.nearWall=.12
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
    const snap=this.grounded?Math.max(.12,Math.hypot(u.x,u.z)*dt*1.05):0
    if(p.y<=floor+snap&&u.y<=0){
      if(!this.grounded&&u.y<-4){
        this.landing=clamp(-u.y/32)
        this.sound.event('land')
      }
      p.y=floor
      u.y=0
      this.grounded=true
      this.coyote=.11
    }else{
      if(p.y<floor) p.y=floor
      this.grounded=false
    }
  }
}

import {clamp,lerp,v} from './math.js'

const LEAP=32, WALL_LEAP=34, CLEARANCE=4, FULL_KICK=13
const HOP=8.5, STEP_SPEED=3.5, RUN_START=7, FULL_SPEED=16
const REDIRECT=.2, MAX_REDIRECT=9
const CARRY=.28, FADE=.12
export const JUMP_BUFFER=.18
export const DEFAULT_JUMP_BIAS=70
export const DEFAULT_WALL_REBOUND=15

// Save velocity before the slide brake or wall brace takes it away. A prompt
// jump gets the whole approach, then the bonus fades as the pilot settles.
export class SurfaceJump {
  approach=v()
  normal=v()
  constructor(){this.reset()}
  reset(){
    this.wall=null
    this.carry=this.rise=this.pulse=0
    this.approach.set(0,0,0)
    this.normal.set(0,0,0)
  }
  tick(dt,gravity){
    this.carry=Math.max(0,this.carry-dt)
    this.rise=Math.max(0,this.rise-gravity*dt)
    this.pulse=Math.max(0,this.pulse-dt*2.8)
  }
  land(f){
    this.rise=this.pulse=0
    // When a corner and the floor coincide keep the wall normal and its
    // incoming velocity. A wall jump still needs to push clear of the face.
    if(f.nearWall>0)return
    this.wall=null
    this.approach.copy(f.velocity)
    this.carry=CARRY
  }
  touchWall(f,wall,nx,nz){
    if(!f.nearWall||this.wall!==wall||this.normal.x!==nx||this.normal.z!==nz){
      this.approach.copy(f.velocity)
      this.normal.set(nx,0,nz)
      this.wall=wall
      this.carry=CARRY
    }
    f.nearWall=.14
  }
  release(f,surface){
    if(!surface)return
    for(const h of f.hooks){
      if(!h.active||(!h.pinned&&h.object!==surface))continue
      f.detach(h)
      h.blocked=h.held
    }
  }
  ceiling(f,surface){
    this.release(f,surface)
    this.reset()
    f.velocity.y=-Math.max(HOP,f.velocity.y*.5)
    f.jump=f.coyote=f.nearWall=0
    f.sound.event('jump',0,0)
  }
  takeOff(f,landing){
    if(f.jump<=0)return false
    const wall=this.wall&&(f.nearWall>0||f.wallHook)
    if(!wall&&!f.grounded&&f.coyote<=0)return false
    const u=f.velocity, incoming=this.approach
    const carry=clamp(this.carry/FADE)
    // Never let a saved landing slow down a faster run. A late wall kick
    // still gets its own outward impulse after the stored speed has expired.
    if((wall||!this.wall)&&Math.hypot(incoming.x,incoming.z)*carry>Math.hypot(u.x,u.z)){
      u.x=incoming.x*carry
      u.z=incoming.z*carry
    }
    const direction=f.moveDirection()
    let strength=wall?WALL_LEAP:LEAP
    if(wall){
      // Leave travel along the face intact. Even at zero rebound the
      // pilot needs a little clearance to avoid catching the same wall.
      const n=this.normal, normalSpeed=u.dot(n)
      const rebound=(f.settings.wallRebound??DEFAULT_WALL_REBOUND)/100
      const impact=Math.max(0,-normalSpeed)
      const kick=Math.max(lerp(CLEARANCE,FULL_KICK,rebound),impact*rebound)
      u.addScaledVector(n,Math.max(0,kick-normalSpeed))
      // Bracing zeroes vertical speed too. Keep a fast climb through a
      // prompt kick, but never restore a fall or a settled brace.
      if(f.wallHook)u.y=Math.max(u.y,incoming.y*carry)
      // Redirect some absorbed speed into lift or the aimed jump. At
      // full rebound the entire impact already went into the kick.
      strength+=Math.min(MAX_REDIRECT,Math.max(0,impact-kick)*REDIRECT)
      direction.addScaledVector(n,-Math.min(0,direction.dot(n)))
    }
    // A jump frees the braced surface, including any second line still
    // travelling to it. Held reels must be pressed again to reconnect.
    this.release(f,wall?this.wall:landing??f.roofHook?.object)
    // Only horizontal travel earns a power jump. Count a recent slide's
    // restored speed, but never the fall or the push from this jump.
    const speed=Math.hypot(u.x,u.z)
    const t=clamp((speed-RUN_START)/(FULL_SPEED-RUN_START))
    const power=wall?1:t*t*(3-2*t)
    const bias=f.settings.jumpBias??DEFAULT_JUMP_BIAS
    direction.multiplyScalar(bias).setY(100-bias).setLength(strength)
    if(!wall){
      // Give simultaneous WASD + Space a small step from rest. It can't
      // stack past walking speed, even with repeated buffered taps.
      const step=Math.max(0,STEP_SPEED-speed)/LEAP
      direction.x*=power+step
      direction.z*=power+step
      direction.y=lerp(HOP,direction.y,power)
    }
    u.x+=direction.x
    u.z+=direction.z
    u.y=Math.max(u.y,direction.y)
    this.rise=direction.y
    this.pulse=power
    this.wall=null
    this.carry=0
    f.coyote=f.jump=f.nearWall=f.slideBrake=f.landing=0
    f.grounded=false
    f.startTrick()
    f.sound.event('jump',0,power)
    return true
  }
}

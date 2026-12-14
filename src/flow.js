import {v,clamp,damp} from './math.js'
import {roofAt} from './world.js'

const connected=h=>h.active&&h.age>=h.travel&&!h.pinned
const LEAD=.15, RAMP=.2

// State for the Flow model. Simulation time only, so camera refresh and sound
// never drive a flight reward or the timing of a swap.
export class Flow {
  incoming=v()
  projected=v()
  sample=v()
  path=v()
  exit=v()
  nearby=[]
  constructor(){this.reset()}
  reset(){
    this.boostKick=this.arc=this.tension=this.chainTime=0
    this.reward=this.releaseTime=this.cleanTime=this.diveSpeed=0
    this.turn=this.swapDelay=this.rewardDelay=this.nextCatch=0
    this.sideBefore=0
    this.paired=false
    this.exit.set(0,0,0)
  }
  begin(f,dt){
    this.incoming.copy(f.velocity)
    this.swapDelay-=dt
    this.releaseTime-=dt
    this.rewardDelay-=dt
    this.nextCatch-=dt
    this.boostKick*=Math.exp(-dt*6)
    this.reward=Math.max(0,this.reward-dt*.075)
    this.diveSpeed=Math.max(0,this.diveSpeed-dt*11,-f.velocity.y)
    this.chainTime+=dt
    this.tension=0
    this.arc=damp(this.arc,0,3,dt)
  }
  plan(f){
    const speed=f.velocity.length()
    this.projected.copy(f.origin).addScaledVector(f.velocity,LEAD)
    this.path.copy(f.velocity).normalize()
    this.turn=clamp(Math.abs(this.path.dot(f.right))*1.5)
    this.ideal=45+clamp(speed*.72,0,45)-this.turn*42
  }
  // On an assisted miss, score visible anchors for the path as well as for aim.
  // Check the line from the predicted rig to avoid catching a hidden backside.
  score(f,b,x,y,z,len){
    const edge=Math.min(x-b.x0,b.x1-x)
    const corner=Math.max(edge,Math.min(z-b.z0,b.z1-z))
    const ray=this.sample.set(x,y,z).sub(f.origin).normalize()
    const along=ray.dot(this.path)
    const toward=ray.dot(f.forward)
    const cost=.009*Math.abs(len-this.ideal)
      +.46*(1-along)*(1-this.turn)+.3*(1-toward)-this.turn*.34*clamp(1-corner/4)
    ray.set(x,y,z).sub(this.projected)
    const ahead=ray.length()
    if(ahead<2||f.world.cast(this.projected,ray.normalize(),ahead)<ahead-.12)return Infinity
    // Penalize a pull that would steer straight into a near obstacle.
    ray.multiplyScalar(.4).add(this.path).normalize()
    return cost+(f.world.cast(f.origin,ray,13,null,.45)<12?.85:0)
  }
  handoff(f){
    const [a,b]=f.hooks, {velocity,forward,origin}=f
    if(this.swapDelay>0||!connected(a)||!connected(b)||a.object===b.object)return
    if(a.dir.dot(f.right)>=0||b.dir.dot(f.right)<=0)return
    const speed=velocity.dot(forward)
    if(speed<18||speed<velocity.length()*.78)return
    const h=a.point.dot(forward)<b.point.dot(forward)?a:b
    const delta=this.sample.subVectors(h.point,origin)
    if(delta.dot(forward)>speed*LEAD)return
    const t=Math.max(0,delta.dot(velocity)/velocity.lengthSq())
    // A deliberate approach to a wall must still end in a brace.
    if(delta.addScaledVector(velocity,-t).lengthSq()<3.5**2)return
    f.acquire(h,true)
    if(!h.target)return
    const next=h.target
    f.detach(h,true)
    h.target=next
    h.cooldown=0
    f.fire(h)
    this.swapDelay=h.travel
    if(this.chainTime>.22){
      this.earn(.075)
      this.chainTime=0
    }
  }
  prepare(f){
    const [a,b]=f.hooks
    this.paired=a.held&&b.held&&a.active&&b.active&&a.object!==b.object&&
      a.dir.dot(f.right)<0&&b.dir.dot(f.right)>0
    this.sideBefore=f.velocity.dot(f.right)
    this.high=-Infinity
    for(const h of f.hooks)if(connected(h))this.high=Math.max(this.high,h.point.y)
  }
  motor(h,boost,dt){
    // Passive pivot responds on contact. Reeling builds over the next 200 ms.
    const age=h.age-h.travel
    const ramp=clamp((age+dt)/RAMP)
    const tight=boost&&!this.paired?1.28:1
    return ramp*tight
  }
  redirect(f,dt,diving){
    const {velocity:u,right}=f
    const speed=u.length()
    if(this.paired){
      // Only balance opposing reels. Releasing either button restores the
      // remaining reel's full steering authority on that same physics step.
      const lateral=u.dot(right)
      const balance=clamp(1-Math.abs(this.sideBefore)/Math.max(12,speed*.6))
      u.addScaledVector(right,-(lateral-this.sideBefore)*.8*balance)
    }else if(!diving&&speed>8){
      // Catch a plunge on a high cable. Rotate existing velocity toward the
      // rising tangent, retaining its magnitude instead of deleting fall speed.
      const line=f.hooks.find(connected)
      const radial=u.dot(line.dir)
      if(line.dir.y>.12&&radial<0&&u.y<0){
        const tangent=this.sample.copy(u).addScaledVector(line.dir,-radial)
        if(tangent.lengthSq()>4)u.lerp(tangent.normalize().multiplyScalar(speed),1-Math.exp(-dt*8)).setLength(speed)
      }
    }
    this.tension=clamp(f.pull.length()/170)
    this.arc=damp(this.arc,clamp(u.y/19,-1,1),14,dt)
  }
  lift(f,base){
    const over=clamp((f.origin.y-this.high)/8)
    // Opposed cables give the stable avenue path. Ease off lift at the
    // top so a succession of high anchors doesn't launch us above town.
    if(this.paired)return Math.max(0,base-12-3*over-.6*Math.max(0,f.velocity.y))
    // A side swing falls into its trough. The rising part comes from cable
    // tension. A straight approach to a face can still reel to its endpoint.
    const h=f.hooks.find(connected)
    const alignment=clamp(h.dir.dot(f.velocity)/Math.max(1,f.velocity.length()))
    const side=clamp((1-alignment)*2.3)
    return (base-12*over)*(1-.85*side)*clamp(1-h.dir.y*.95,.32,1)
  }
  release(f){
    const speed=f.velocity.length()
    if(speed<13||f.grounded)return
    this.exit.copy(f.velocity).normalize()
    this.releaseTime=.18
    this.nextCatch=.72
    if(speed>31&&Math.abs(this.exit.y)<.24&&this.cleanTime>.28&&this.rewardDelay<=0){
      this.earn(.19)
      this.rewardDelay=.48
    }
  }
  catchLine(speed){
    // A clean, prompt manual transfer earns a single bonus, even when the
    // player fires both hooks together. Bailouts and resets clear the window.
    if(this.nextCatch>0&&this.chainTime>.32&&speed>30&&this.cleanTime>.32){
      this.earn(.12)
      this.chainTime=0
    }
    this.nextCatch=0
  }
  jet(f,boost,hooked){
    if(!boost)return 1
    if(!f.boosting)this.boostKick=1
    if(hooked&&f.velocity.lengthSq()>25){
      // Follow the moving tangent, with a small upward and aiming component.
      f.boostDirection.lerp(this.sample.copy(f.velocity).normalize(),.82).normalize()
    }else if(!hooked&&!f.grounded&&this.releaseTime>0){
      f.boostDirection.lerp(this.exit,clamp(this.releaseTime/.075)).normalize()
      return 1.42
    }
    return 1
  }
  earn(amount){this.reward=clamp(this.reward+amount)}
  impact(){
    this.cleanTime=this.reward=this.diveSpeed=this.releaseTime=this.nextCatch=0
  }
  finish(f,dt,total,hooked){
    const u=f.velocity, prev=this.incoming
    const speed=Math.hypot(u.x,u.z)
    const cross=prev.x*u.z-prev.z*u.x
    const dot=prev.x*u.x+prev.z*u.z
    const rate=speed>6?Math.atan2(cross,dot)/dt:0
    f.bank=damp(f.bank,clamp(rate*.32,-1,1),9,dt)
    if(!f.grounded){
      this.cleanTime+=dt
      if(hooked&&this.diveSpeed>17&&u.y>-3&&speed>36){
        this.earn(.24)
        this.diveSpeed=0
      }
      if(this.cleanTime>.32&&speed>32){
        if(hooked)this.earn(dt*.18*clamp(Math.abs(rate)/2))
        if(f.pos.y-f.world.floor(f.pos)<4)this.earn(dt*.18)
      }
      if(hooked||f.boosting)this.clearCorner(f,dt,speed)
    }
    // Clean flight earns less drag and a higher soft limit. No free thrust.
    const drag=(.045+total*.0016+Math.max(0,total-49-7*this.reward)*.056)*(1-.32*this.reward)
    u.multiplyScalar(Math.exp(-dt*drag)).clampLength(0,68+6*this.reward)
  }
  clearCorner(f,dt,speed){
    if(speed<15)return
    const {pos:p,velocity:u}=f
    const range=Math.min(10,speed*.17)
    const nearby=f.world.around(p.x,p.z,range+1,this.nearby)
    let first=.17,angle=0
    for(const b of nearby){
      if(f.hooks.some(h=>h.active&&h.object===b))continue
      for(const xFace of [true,false]){
        const across=xFace?u.x:u.z
        if(Math.abs(across)<1)continue
        const low=xFace?b.x0:b.z0,high=xFace?b.x1:b.z1
        const plane=across>0?low-.43:high+.43
        const t=(plane-(xFace?p.x:p.z))/across
        if(t<=0||t>=first||speed*t>range)continue
        const x=p.x+t*u.x,z=p.z+t*u.z,y=p.y+t*u.y
        if(y>roofAt(b,clamp(x,b.x0,b.x1),clamp(z,b.z0,b.z1))-.7||y+1.8<b.bottom)continue
        const at=xFace?z:x, min=(xFace?b.z0:b.x0)-.55,max=(xFace?b.z1:b.x1)+.55
        if(at<min||at>max)continue
        const error=at-min<max-at?min-at:max-at
        if(Math.abs(error)>1.35)continue
        first=t
        angle=clamp(error/(t*speed),-.35,.35)*Math.sign(across)*(xFace?1:-1)
      }
    }
    if(angle){
      const a=angle*clamp(dt*26),c=Math.cos(a),s=Math.sin(a),x=u.x
      u.x=x*c-u.z*s
      u.z=x*s+u.z*c
    }
  }
}

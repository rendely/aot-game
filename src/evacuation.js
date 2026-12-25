import * as T from 'three'
import {clamp,damp,random,smooth,v} from './math.js'
import {gate} from './world.js'
import {contactShadow,lit} from './lighting.js'

// Streets run north between the two basins or under the viaduct. Round
// each corner inside the intersection, then merge into the central lane.
const finish=gate.exit-58
function route(x,start,cross){
  const points=[v(x,0,start)]
  if(x){
    const s=Math.sign(x)
    const corner=(a,b,c)=>{
      points.push(a)
      for(let i=1;i<=8;i++){
        const u=i/8
        points.push(a.clone().multiplyScalar((1-u)**2).addScaledVector(b,2*u*(1-u)).addScaledVector(c,u*u))
      }
    }
    if(start>cross+5)corner(v(x,0,cross+5),v(x,0,cross),v(x-5*s,0,cross))
    corner(v(5*s,0,cross),v(0,0,cross),v(0,0,cross-5))
  }
  points.push(v(0,0,finish))
  let length=0
  const segments=[]
  for(let i=1;i<points.length;i++){
    const from=points[i-1],dir=points[i].clone().sub(from)
    const start=length
    length+=dir.length()
    segments.push({from,dir:dir.normalize(),start,end:length})
  }
  return {segments,length}
}
const paths=[route(27,66,66),route(89.5,148,22),route(-89.5,148,22),
  route(89.5,14,-154),route(-89.5,14,-154),route(-27,66,66)]
const lanes=[-2.36,-1.4,-.47,.47,1.4,2.36]
const perPath=16
export const crowdSize=paths.length*perPath
function place(r){
  const segments=r.path.segments
  while(r.segment<segments.length-1&&r.travel>segments[r.segment].end)r.segment++
  const {dir,from,start}=segments[r.segment]
  const lane=r.lane+.19*Math.sin(r.travel*.25+r.seed)+r.dodge
  r.pos.copy(from).addScaledVector(dir,r.travel-start)
  r.pos.x-=dir.z*lane
  r.pos.z+=dir.x*lane
  r.direction=dir
}

const sight=v(),origin=v()
function open(world,t,p){
  origin.copy(t.pos).y=1.25
  sight.subVectors(p,origin)
  const distance=sight.length()
  return world.cast(origin,sight.normalize(),distance)>=distance
}

export class Evacuation {
  constructor(){this.reset()}

  reset(){
    this.escaped=this.hit=0
    const rnd=this.rnd=random(715)
    this.people=Array.from({length:crowdSize},(_,i)=>{
      const path=paths[Math.floor(i/perPath)],index=i%perPath
      // Start mid-evacuation, including a group already at the gate.
      const spacing=i<perPath?24:i>=perPath*5?6:15
      const travel=spacing*(index-index%3)+index%3*3+rnd()*4
      const r={path,travel,segment:0,lane:lanes[i%6],pos:v(),pace:4.25+1.42*rnd(),
        seed:6.28*rnd(),size:.9+.15*rnd(),phase:rnd()*6.28,side:0,dodge:0,panic:0,fall:0,wait:0}
      place(r)
      r.yaw=Math.atan2(r.direction.x,r.direction.z)
      return r
    })
  }

  step(dt){
    for(const r of this.people){
      if(r.wait){
        r.wait=Math.max(0,r.wait-dt)
        if(r.wait)continue
        r.segment=r.travel=r.fall=r.dodge=r.panic=0
        place(r)
        r.yaw=Math.atan2(r.direction.x,r.direction.z)
      }
      if(r.fall){
        r.fall+=dt
        if(r.fall>2.7)r.wait=2+this.rnd()*9
        continue
      }
      const distance=r.pace*dt*(1+.22*r.panic)
      r.travel+=distance
      if(r.travel>=r.path.length){
        this.escaped++
        r.wait=1+this.rnd()*10
        continue
      }
      r.phase+=distance*2.15/r.size
      r.panic=Math.max(0,r.panic-dt*.62)
      r.dodge=damp(r.dodge,r.panic*r.side,5,dt)
      place(r)
      const angle=Math.atan2(r.direction.x,r.direction.z)-r.yaw
      r.yaw+=Math.atan2(Math.sin(angle),Math.cos(angle))*(1-Math.exp(-14*dt))
    }
  }

  // Acquire a runner crossing the forward arc. Keep this separate from
  // pilot pursuit, warnings, captures and the player's damage checks.
  consider(t,world,pilot){
    if(!t.hp||t.attack||t.cooldown)return
    const range=(pilot.x-t.pos.x)**2+(pilot.z-t.pos.z)**2
    if(t.chasing&&(t.boss||range<Math.max(16,t.height)**2))return
    const sin=Math.sin(t.yaw),cos=Math.cos(t.yaw),scale=t.height/10
    const windup=t.boss?1.74:.58,reach=scale*4.6
    let closest=reach*reach,victim
    for(const r of this.people){
      if(r.fall||r.wait||r.pos.z<gate.exit)continue
      const dx=r.pos.x-t.pos.x+r.direction.x*windup*r.pace
      const dz=r.pos.z-t.pos.z+r.direction.z*windup*r.pace
      const gap=dx*dx+dz*dz
      if(gap>closest||dx*sin+dz*cos<.5*scale||!open(world,t,r.pos))continue
      closest=gap
      victim=r
    }
    if(!victim)return
    const aim=victim.pos.clone().addScaledVector(victim.direction,victim.pace*windup).setY(.9)
    if(!open(world,t,aim))return
    const hand=Math.sign((aim.x-t.pos.x)*cos-(aim.z-t.pos.z)*sin)||1
    if(t.boss&&t.body.limbs.find(l=>l.s===hand).elbowMark.cut)return
    t.hand=hand
    t.attack={type:'sweep',victim,aim,windup,age:0,recovery:t.boss?2.58:.86}
    for(const r of this.people){
      if(r===victim||r.wait||r.fall||r.pos.distanceToSquared(aim)>85)continue
      const dx=r.pos.x-aim.x,dz=r.pos.z-aim.z
      r.side=clamp(Math.sign(dz*r.direction.x-dx*r.direction.z)*1.16,-2.84-r.lane,2.84-r.lane)
      r.panic=1
    }
  }

  sweep(t,world,dt){
    const a=t.attack
    a.age+=dt
    t.velocity.set(0,0,0)
    t.speed=damp(t.speed,0,12,dt)
    t.pivot=damp(t.pivot,0,12,dt)
    if(a.age>=a.windup&&!a.resolved){
      a.resolved=true
      // Committed swings can miss a runner who has rounded a corner.
      for(const r of this.people){
        if(r.fall||r.wait||r.pos.z<gate.exit||r.pos.distanceToSquared(a.aim)>(.09*t.height+.64)**2)continue
        if(!open(world,t,r.pos))continue
        r.fall=.001
        this.hit++
      }
    }
    if(a.age>=a.windup+a.recovery){
      t.attack=null
      t.cooldown=t.boss?2:.65
    }
  }
}

const coats=[0x356475,0xac4c33,0xe9ca93,0x726268,0x4a775a,0xc78332,0x6c3f44,0x58739c]
const skin=[0xb97754,0xe4a277,0xffcea0,0x93583d]
const hair=[0x352520,0x624030,0x99603a,0x514849,0xc5a571]
const boots=0x3d2926,ink=0x313447
// One shared set of instance buffers. Even a full street takes three draws.
export class CrowdView {
  constructor(scene){
    const batch=(geometry,count,material)=>{
      const mesh=new T.InstancedMesh(geometry,material,count*crowdSize)
      mesh.frustumCulled=false
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
      mesh.receiveShadow=!material.transparent
      scene.add(mesh)
      return mesh
    }
    const material=lit(new T.MeshLambertMaterial())
    this.clothes=batch(new T.CylinderGeometry(.83,1,1,7),19,material)
    this.heads=batch(new T.SphereGeometry(1,8,6),8,material)
    this.shadows=batch(new T.CircleGeometry(1,12),1,contactShadow(0x251926))
    this.shadows.material.opacity=.74
    const root=new T.Matrix4(),spine=new T.Matrix4(),link=new T.Matrix4(),part=new T.Matrix4()
    const pose=new T.Matrix4(),local=new T.Matrix4(),color=new T.Color(),sphere=new T.Sphere(v(),2)
    const piece=(mesh,parent,tint,x,y,z,w,h,d)=>{
      local.makeScale(w,h,d).setPosition(x,y,z)
      const i=mesh.count++
      mesh.setMatrixAt(i,part.multiplyMatrices(parent,local))
      mesh.setColorAt(i,color.setHex(tint))
    }
    const limb=(...args)=>piece(this.clothes,...args)
    const round=(...args)=>piece(this.heads,...args)
    this.update=(crowd,cam,frustum,enabled)=>{
      const {clothes,heads,shadows}=this
      clothes.count=heads.count=shadows.count=0
      if(!enabled)return
      for(let i=0;i<crowd.people.length;i++){
        const r=crowd.people[i],p=r.pos
        if(r.wait||p.distanceToSquared(cam.position)>158**2)continue
        sphere.center.copy(p).y=1
        if(!frustum.intersectsSphere(sphere))continue
        const {phase,panic,fall}=r
        const swing=Math.sin(phase),beat=Math.cos(phase),drop=smooth(fall/.42)
        const size=r.size*(1-smooth((fall-2.36)/.34))*smooth((p.z-finish)/12)
        if(size<.01)continue
        const height=(.89-.051*Math.cos(2*phase-.8))*(1-drop)+.205*drop
        const coat=coats[i%coats.length],face=skin[(i*7)%4],locks=hair[i%hair.length]
        const pants=i%3?ink:0x60433a
        const ground=p.z<gate.exit?0:.045
        root.makeRotationY(r.yaw+.095*Math.cos(phase*.5+r.seed))
        root.setPosition(p.x,ground+size*height,p.z)
        root.multiply(pose.makeRotationX(drop*1.55)).multiply(pose.makeScale(size,size,size))
        spine.multiplyMatrices(root,pose.makeRotationX((.27+.13*panic+.047*beat)*(1-drop)))
        spine.multiply(pose.makeRotationY(.23*swing))
        limb(spine,coat,0,.247,0,.223,.584,.146)
        limb(spine,boots,0,.065,0,.225,.064,.152)
        limb(spine,coat,0,-.065,0,.245,.20,.168)
        limb(spine,i%3?0xf1d5ac:0xa93921,0,.53,0,.18,.095,.145)
        if(i%3!==1)limb(spine,0x734831,0,.3,-.161,.168,.37,.12)
        // Hair caps, buns, hoods and scarves break up the crowd silhouette.
        round(spine,face,0,.681,.045,.132,.174,.145)
        round(spine,locks,0,.788,.012,.152,.12,.163)
        round(spine,locks,0,.682,-.049,.144,.13,.118)
        round(spine,face,0,.684,.178,.031,.038,.031)
        if(i%4===0)round(spine,locks,0,.755,-.17,.091,.092,.1)
        if(i%4===2)round(spine,coat,0,.81,0,.19,.126,.183)
        for(const s of [-1,1]){
          round(spine,ink,.052*s,.709,.173,.016,.012,.012)
          const step=s*swing,knee=Math.max(0,s*beat)
          link.multiplyMatrices(root,pose.makeRotationX((-.66*step-.48*knee-.17)*(1-drop)).setPosition(s*.112,0,0))
          limb(link,pants,0,-.21,0,.089,.46,.102)
          link.multiply(pose.makeRotationX((.37+1.27*knee)*(1-drop)).setPosition(0,-.435,0))
          limb(link,pants,0,-.21,0,.066,.442,.076)
          limb(link,boots,0,-.42,.056,.076,.138,.14)
          link.multiplyMatrices(spine,pose.makeRotationX(.19+.86*step).setPosition(s*.211,.455,0))
          link.multiply(pose.makeRotationZ(s*(.19+.29*panic+.7*drop)))
          limb(link,coat,0,-.138,0,.082,.337,.087)
          link.multiply(pose.makeRotationX(-1.28-.18*beat+.98*drop).setPosition(0,-.28,0))
          limb(link,coat,0,-.125,0,.064,.265,.072)
          limb(link,face,0,-.291,0,.056,.13,.063)
        }
        pose.makeRotationX(-Math.PI/2).setPosition(p.x,ground+.09,p.z)
        shadows.setMatrixAt(shadows.count++,pose.multiply(local.makeScale(.46*size,(.69+drop*.47)*size,1)))
      }
      for(const mesh of [heads,clothes,shadows]){
        mesh.instanceMatrix.needsUpdate=true
        if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true
      }
    }
  }
}

import * as T from 'three'
import {v,random} from './math.js'
import {bloom} from './lighting.js'
import {gate,LIMIT,roofAt} from './world.js'

export const DEFAULT_GAS=100
export const STRIKE_GAS=5
const RESPAWN=30, RADIUS=2.6

// Use the road grid in both districts. Include street pickups under bridges
// and low roof ridges, skipping towers and the launch platforms.
export function stations(world){
  const spots=[],rand=random(716)
  for(let i=-5;i<=5;i++){
    const x=i===0?0:Math.sign(i)*(3.5+43*Math.abs(i))
    for(let j=-5;j<=5;j++){
      const z=44*j+22
      if((i+j)%2===0){
        const point=v(x,.95,z)
        if(!world.floor(point))spots.push(point)
      }else{
        const point=v(x+(i>0?-13:13),0,z-13)
        const roof=world.around(point.x,point.z,0).find(b=>b.slope&&b.axis!==2&&
          point.x>=b.x0&&point.x<=b.x1&&point.z>=b.z0&&point.z<=b.z1)
        if(!roof||rand()<.25)continue
        point.set(roof.x,roofAt(roof,roof.x,roof.z)+1.2,roof.z)
        spots.push(point)
      }
    }
  }
  return spots.concat(world.refillSites).map(pos=>({pos,wait:0}))
}

export class Refills {
  constructor(world){
    this.spots=stations(world)
    this.reset()
  }
  reset(){
    for(const spot of this.spots)spot.wait=0
    this.nearest=null
  }
  step(f,dt){
    const rig=f.rigPosition(f.origin)
    const inGate=rig.z>=gate.exit&&rig.z<=-LIMIT
    let best=Infinity
    this.nearest=null
    for(const spot of this.spots){
      spot.wait=Math.max(0,spot.wait-dt)
      if(spot.wait||f.gasFraction===1)continue
      const distance=rig.distanceToSquared(spot.pos)
      if(distance<RADIUS*RADIUS){
        f.gasFraction=1
        spot.wait=RESPAWN
        f.sound.event('refill')
        this.nearest=null
      }else if(distance<best&&spot.pos.y<2){
        // An empty tank means the pilot has to walk. Don't point them
        // straight through the dividing wall to a closer supply.
        if(!inGate&&(rig.z<gate.exit)!==(spot.pos.z<gate.exit))continue
        best=distance
        this.nearest=spot.pos
      }
    }
  }
}

// Tanks, beacons and halos each take one draw for the entire district.
export function canisterView(group,refills){
  const parts=[
    [0,.32,.96,0x14334a],[0,.33,.61,0x12e3c0],
    [-.34,.35,.07,0xffbc39],[.34,.35,.07,0xffbc39],
    [.51,.21,.1,0xbad3d7],[.64,.095,.2,0x304c58],[.75,.2,.07,0xffbc39]
  ]
  const count=refills.spots.length
  const tanks=new T.InstancedMesh(new T.CylinderGeometry(1,1,1,12),
    new T.MeshLambertMaterial({emissive:0x032022}),count*parts.length)
  const beacons=new T.InstancedMesh(new T.OctahedronGeometry(1),
    new T.MeshBasicMaterial({color:new T.Color(.075,3.6,2.1)}),count)
  const obj=new T.Object3D(),color=new T.Color()
  for(let i=0;i<count;i++)for(let j=0;j<parts.length;j++)
    tanks.setColorAt(i*parts.length+j,color.setHex(parts[j][3]))
  group.add(tanks,beacons)
  const halos=bloom(group,count,0x27ffda,3.4)
  halos.instanceMatrix=beacons.instanceMatrix
  // The active instance list changes on pickup and respawn.
  tanks.frustumCulled=beacons.frustumCulled=false
  return time=>{
    tanks.count=beacons.count=0
    for(const {pos,wait} of refills.spots){
      if(wait)continue
      const bob=.12*Math.sin(time*2.7+pos.x+pos.z)
      for(const [y,r,h] of parts){
        obj.position.copy(pos).y+=bob+y
        obj.scale.set(r,h,r)
        obj.updateMatrix()
        tanks.setMatrixAt(tanks.count++,obj.matrix)
      }
      obj.position.copy(pos).y+=bob+1.65
      obj.scale.set(.36,.53,.36)
      obj.updateMatrix()
      beacons.setMatrixAt(beacons.count++,obj.matrix)
    }
    halos.count=beacons.count
    tanks.instanceMatrix.needsUpdate=beacons.instanceMatrix.needsUpdate=true
  }
}

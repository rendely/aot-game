import { v } from './math.js'

export const spawn = v(0, 23, 96)
export const LIMIT = 270
export const gate = {halfWidth:8, spring:10, depth:10, get exit(){return -LIMIT-this.depth}}
// The old north wall now divides the two cities. The flight boundary
// runs down the centre of the outer ramparts, including above the roofs.
export const NORTH = gate.exit-320
export const bounds = {x0:-LIMIT-5,x1:LIMIT+5,z0:NORTH-5,z1:LIMIT+5}
const SIZE = 24
const cell = n => Math.floor(n/SIZE)
const key = (x,z) => 256*x+z
export function roofAt(b,x,z) {
  const dx=Math.abs(x-b.x),dz=Math.abs(z-b.z)
  return b.top - (b.axis===2?Math.max(dx,dz):b.axis===0?dx:dz)*b.slope
}

// The same convex solids drive collision, camera occlusion, and cable visibility.
// Normals face out. A sloped roof only adds two clipping planes to the box.
export class World {
  cells = new Map()
  refillSites = []
  stamp = 0
  scratch = []
  add(x,z,w,d,h,rise=0,axis=0,bottom=0) {
    const x0=x-w/2, x1=x+w/2, z0=z-d/2, z1=z+d/2
    const slope=2*rise/(axis===1?d:w)
    const planes=[[1,0,0,x1],[-1,0,0,-x0],[0,0,1,z1],[0,0,-1,-z0],[0,1,0,h+rise]]
    if(bottom)planes.push([0,-1,0,-bottom])
    if (rise) for (const s of [-slope,slope]) {
      if(axis!==1)planes.push([s,1,0,h+rise+x*s])
      if(axis!==0)planes.push([0,1,s,h+rise+z*s])
    }
    const solid={x,z,x0,x1,z0,z1,top:h+rise,h,axis,slope,planes,bottom,stamp:0}
    for (let i=cell(x0);i<=cell(x1);i++) for(let j=cell(z0);j<=cell(z1);j++){
      const k=key(i,j)
      if(!this.cells.has(k)) this.cells.set(k,[])
      this.cells.get(k).push(solid)
    }
    return solid
  }

  around(x,z,r,out=this.scratch) {
    out.length=0
    ++this.stamp
    for(let i=cell(x-r);i<=cell(x+r);i++) for(let j=cell(z-r);j<=cell(z+r);j++){
      const list=this.cells.get(key(i,j))
      if(!list) continue
      for(const b of list) if(b.stamp!==this.stamp){
        b.stamp=this.stamp
        out.push(b)
      }
    }
    return out
  }

  // Unit direction, result in metres. Use a caller-owned hit object to avoid GC.
  cast(p,dir,limit,hit,margin=0) {
    let nearest=limit, object=null
    const xEnd=p.x+dir.x*limit, zEnd=p.z+dir.z*limit
    // A negative margin shrinks solids, never the segment's grid bounds.
    const pad=Math.max(0,margin)
    const xMin=Math.min(p.x,xEnd)-pad,xMax=Math.max(p.x,xEnd)+pad
    const zMin=Math.min(p.z,zEnd)-pad,zMax=Math.max(p.z,zEnd)+pad
    const yMin=Math.min(p.y,p.y+dir.y*limit)-pad
    ++this.stamp
    for(let i=cell(xMin);i<=cell(xMax);i++) for(let j=cell(zMin);j<=cell(zMax);j++){
      const list=this.cells.get(key(i,j))
      if(!list) continue
      candidates: for(const b of list){
        if(b.stamp===this.stamp) continue
        b.stamp=this.stamp
        if(b.x1<xMin||b.x0>xMax||b.z1<zMin||b.z0>zMax||b.top<yMin) continue
        let near=0,far=nearest
        for(const [nx,ny,nz,d] of b.planes){
          const den=nx*dir.x+ny*dir.y+nz*dir.z
          const dist=d+margin-nx*p.x-ny*p.y-nz*p.z
          if(Math.abs(den)<1e-8){ if(dist<0) continue candidates }
          else if(den<0) near=Math.max(near,dist/den)
          else far=Math.min(far,dist/den)
          if(far<=near) continue candidates
        }
        if(near<nearest){ nearest=near; object=b }
      }
    }
    if(hit) hit.object=object
    return nearest
  }

  floor(p) {
    let height=0
    for(const b of this.around(p.x,p.z,0)){
      if(p.y>=b.bottom&&p.x>=b.x0&&p.x<=b.x1&&p.z>=b.z0&&p.z<=b.z1)
        height=Math.max(height,roofAt(b,p.x,p.z))
    }
    return height
  }
}

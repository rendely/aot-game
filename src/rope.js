import {clamp,v} from './math.js'

// Build only the edges of solids that a cable actually touches. Intersect
// pairs of collision planes, then trim each line to the rest of the solid.
const cache=new WeakMap()
function edgesOf(solid){
  if(cache.has(solid))return cache.get(solid)
  const edges=[]
  const planes=solid.planes.map(([x,y,z,d])=>({n:v(x,y,z),d}))
  for(let i=0;i<planes.length;i++)for(let j=0;j<i;j++){
    const a=planes[i],b=planes[j]
    const axis=v().crossVectors(a.n,b.n)
    const sq=axis.lengthSq()
    if(sq<1e-12)continue
    const start=b.n.clone().multiplyScalar(a.d).addScaledVector(a.n,-b.d).cross(axis).divideScalar(sq)
    axis.normalize()
    let low=-Infinity,high=Infinity
    for(const {n,d} of planes){
      const along=n.dot(axis),gap=d-n.dot(start)
      if(Math.abs(along)<1e-8){
        if(gap< -1e-6){high=-Infinity;break}
      }else if(along<0)low=Math.max(low,gap/along)
      else high=Math.min(high,gap/along)
    }
    // Street-level buildings have no bottom collision plane.
    if(low===-Infinity&&axis.y>0)low=-start.y/axis.y
    if(high===Infinity&&axis.y<0)high=-start.y/axis.y
    if(high-low>1e-5)edges.push({start:start.addScaledVector(axis,low),axis,length:high-low})
  }
  cache.set(solid,edges)
  return edges
}

// Unfold the two legs into a plane. The shortest path splits the distance
// along the edge in proportion to each endpoint's distance from the edge.
function contact(edge,from,to,out){
  const {start,axis,length}=edge
  const a=out.subVectors(from,start).dot(axis)
  const da=out.addScaledVector(axis,-a).length()
  const b=out.subVectors(to,start).dot(axis)
  const db=out.addScaledVector(axis,-b).length()
  const t=a+(b-a)*da/Math.max(da+db,1e-8)
  out.copy(start).addScaledVector(axis,clamp(t,0,length))
}

export class Rope {
  bend=v()
  candidate=v()
  ray=v()
  hit={}
  edge=null
  tail=0

  clear(){
    this.edge=null
    this.tail=0
  }

  blocked(world,from,to,hit){
    const distance=this.ray.subVectors(to,from).length()
    // Let a rope lie flush against a roof or wall without hitting it again.
    return distance>1e-6&&world.cast(from,this.ray.divideScalar(distance),distance,hit,-.002)<distance
  }

  route(world,from,to){
    if(!this.blocked(world,from,to,this.hit)){
      this.clear()
      return true
    }
    // Stay on the same edge while it works, even if a different route
    // becomes shorter. Switching sides of a building would jerk the pilot.
    if(this.edge&&this.tryEdge(world,this.edge,from,to,Infinity))return true
    this.clear()
    let best=Infinity
    for(const edge of edgesOf(this.hit.object)){
      if(this.tryEdge(world,edge,from,to,best))best=from.distanceTo(this.bend)+this.tail
    }
    return !!this.edge
  }

  tryEdge(world,edge,from,to,best){
    const p=this.candidate
    contact(edge,from,to,p)
    const near=from.distanceTo(p),far=to.distanceTo(p)
    if(near+far>=best||this.blocked(world,from,p)||this.blocked(world,p,to))return false
    this.bend.copy(p)
    this.edge=edge
    this.tail=far
    return true
  }
}

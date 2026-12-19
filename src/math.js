import { Vector3 } from 'three'
export const v = (x=0,y=0,z=0) => new Vector3(x,y,z)
export const clamp = (x,l=0,h=1) => Math.max(l, Math.min(h,x))
export const lerp = (a,b,f) => a+(b-a)*f
export function smooth(x){
  x=clamp(x)
  return x*x*(3-2*x)
}
export const damp = (a,b,k,dt) => lerp(a,b,1-Math.exp(-k*dt))
export const turn = (a,b,k,dt) => damp(a,a+Math.atan2(Math.sin(b-a),Math.cos(b-a)),k,dt)
export function random(seed) {
  return () => {
    seed = (Math.imul(1664525,seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

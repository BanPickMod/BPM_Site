/** Cuts brush triangles along masking-tape edges. A vertex is its flat attribute list; position comes first. */
export type Local=(vertex:number[])=>number[];

/** Returns the parts of a triangle outside the box |local[axis]| <= half[axis], as triangles. */
export function clipOutside(triangle:number[][],local:Local,half:number[]):number[][][] {
  let polygon=triangle.map(v=>({v,l:local(v)}));
  const planes=[0,1,2].flatMap(axis=>[[axis,1],[axis,-1]]);
  // Untouched triangles keep their original vertices.
  if(planes.some(([axis,sign])=>polygon.every(p=>sign*p.l[axis]>=half[axis])))return [triangle];
  const pieces:number[][][]=[];
  for(const [axis,sign] of planes) {
    const outer:typeof polygon=[],inner:typeof polygon=[];
    polygon.forEach((a,i)=>{
      const b=polygon[(i+1)%polygon.length],fa=sign*a.l[axis]-half[axis],fb=sign*b.l[axis]-half[axis];
      (fa>0?outer:inner).push(a);
      if((fa>0)!==(fb>0)) {
        const t=fa/(fa-fb),mix=(x:number[],y:number[])=>x.map((n,j)=>n+(y[j]-n)*t);
        const cut={v:mix(a.v,b.v),l:mix(a.l,b.l)};outer.push(cut);inner.push(cut);
      }
    });
    for(let i=2;i<outer.length;i++)pieces.push([outer[0].v,outer[i-1].v,outer[i].v]);
    polygon=inner;
    if(polygon.length<3)break;
  }
  return pieces;
}

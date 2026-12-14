/** Trace only a region's boundary, including holes. Filling one diamond per
 * tile leaves antialiased internal edges even when they share a Path2D. */
export function tileMask(values: ArrayLike<number>, size: number, minX: number, minY: number, maxX: number, maxY: number, value: number): Path2D {
  const stride=size+1,edges=new Map<number,{end:number;direction:number}[]>();
  const includes=(x:number,y:number)=>x>=minX&&x<=maxX&&y>=minY&&y<=maxY&&values[y*size+x]===value;
  const add=(x:number,y:number,dx:number,dy:number,direction:number)=>{
    const start=y*stride+x,list=edges.get(start)??[];
    list.push({end:(y+dy)*stride+x+dx,direction});edges.set(start,list);
  };
  for(let y=minY;y<=maxY;y++)for(let x=minX;x<=maxX;x++)if(includes(x,y)){
    if(!includes(x,y-1))add(x,y,1,0,0);
    if(!includes(x+1,y))add(x+1,y,0,1,1);
    if(!includes(x,y+1))add(x+1,y+1,-1,0,2);
    if(!includes(x-1,y))add(x,y+1,0,-1,3);
  }
  const path=new Path2D(),point=(id:number):[number,number]=>{
    const x=id%stride,y=Math.floor(id/stride);return[(x-y)*32,(x+y)*16];
  };
  for(const [start,list] of edges)while(list.length){
    path.moveTo(...point(start));let at=start,direction=-1;
    do{
      const next=edges.get(at)!;
      // At a diagonal contact, turn right to keep the two islands separate.
      const turn=direction<0?-1:next.findIndex(edge=>(edge.direction-direction+4)%4===1);
      const edge=next.splice(Math.max(0,turn),1)[0];
      path.lineTo(...point(edge.end));at=edge.end;direction=edge.direction;
    }while(at!==start);
    path.closePath();
  }
  return path;
}

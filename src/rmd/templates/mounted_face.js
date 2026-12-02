// Fixed front assembly. Face coordinates (horizontal, up, outward) map to (-depth,-y,z).
function mountedFacePolygons(model,wallX,chin) {
 const polygons=[],backX=wallX-model.gap;
 const world=([u,v,d])=>[backX-d,-u,chin+v];
 const add=(points,color)=>polygons.push({points:points.map(world),color});
 const loop=(u,v,d,r,n=32)=>Array.from({length:n},(_,i)=>{
   const a=2*Math.PI*i/n;return [u+r*Math.cos(a),v+r*Math.sin(a),d];});
 function connect(a,b,color){
   for(let i=0;i<a.length;i++){const j=(i+1)%a.length;add([a[i],a[j],b[j],b[i]],color);}
 }
 for(const [u,v] of model.post_centers){
   const rings=model.post_profile.map(([height,r])=>loop(u,v,height-model.gap,r));
   add(rings[0],'#a0acb6');
   for(let i=1;i<rings.length;i++)connect(rings[i-1],rings[i],i<3?'#96a2ac':'#c5ccd3');
 }
 const rim=model.vertices.slice(0,model.border),rear=rim.map(([u,v])=>[u,v,0]);
 add(rear,'#393441');connect(rear,rim,'#494053');
 for(const ids of model.facets){
   const [a,b,c]=ids.map(i=>model.vertices[i]);
   const n=norm(cross(b.map((v,i)=>v-a[i]),c.map((v,i)=>v-a[i])));
   const lit=Math.max(0,-.46*n[0]+.55*n[1]+.7*n[2]);
   const rgb=[55+95*lit,49+87*lit,65+99*lit].map(Math.round);
   add([a,b,c],'rgb('+rgb.join(',')+')');
 }
 // Illustrative 15 mm eyes sitting on the measured adhesive floors.
 for(const [u,v,d] of model.eyes){
   const foot=loop(u,v,d,7.5),edge=loop(u,v,d+.9,7.5),crown=loop(u,v,d+2.4,5.6);
   connect(foot,edge,'#c2c5c8');connect(edge,crown,'#e0e2df');add(crown,'#f6f6ee');
   add(loop(u+.5,v-.7,d+2.55,3.65),'#1e1c24');
   add(loop(u-.45,v+.45,d+2.65,.9,12),'#ffffff');
 }
 return polygons;
}

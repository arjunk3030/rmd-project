// Each pattern follows its own spar, including the axial offset between the links.
function drawWingPanels(frame, patterns, poly, line, cloth) {
 const parts=Object.fromEntries(frame.parts.map(part=>[part.name,part]));
 for(const side of ['R','L'])for(const [i,name] of ['inner_spar','outer_spar'].entries()){
  const {p,q}=parts[side+'/'+name], length=Math.hypot(q[1]-p[1],q[2]-p[2]);
  const uy=(q[1]-p[1])/length,uz=(q[2]-p[2])/length,sign=Math.sign(uy);
  const clothSpan=u=>u+(i===1?Math.max(0,u-105)*.24:0);
  const at=([u,v])=>cloth ? [p[0]+v*1.08,p[1]+uy*clothSpan(u),p[2]+uz*clothSpan(u)] : [p[0]+Math.sign(p[0])*2.2,p[1]+uy*u+sign*uz*v,p[2]+uz*u-sign*uy*v];
  const {outline,lines}=patterns[i], points=outline.map(at);
  if(cloth){
   poly(points,i?'#30313a':'#272830');
   for(let j=0;j<points.length;j++)line(points[j],points[(j+1)%points.length],'#575863',.9);
   for(const [a,b] of lines)line(at(a),at(b),'#6c6d76',1.25);
  }else{
   // 2 mm sheet preview. Each sheet is rigidly attached to its own link.
   const back=points.map(([x,y,z])=>[x+Math.sign(x)*2,y,z]);
   poly(points,'#22232a');poly(back,i?'#2c2d36':'#282a32');
   for(let j=0;j<points.length;j++){
    const k=(j+1)%points.length;
    poly([points[j],points[k],back[k],back[j]],'#474953');
   }
  }
 }
}

// Rules of "What is this?" with made-up service answers. node test/lookup.mjs
import { lookup, services } from "../extension/context.js";
let bad=0,n=0;const ok=(name,c,x)=>{n++;if(!c){bad++;console.log("FAIL",name,JSON.stringify(x)?.slice(0,500))}};
// a tiny Wikipedia
const P=(pageid,title,extract,q,x={})=>({pageid,title,extract,description:x.d,pageprops:{...(q&&{wikibase_item:q}),...(x.dis&&{disambiguation:""})},...x.p});
const W=(redir,pages)=>({pages,redir});
const world={
 en:[P(1,"Dan Cohen","Dan Cohen is an American economist who studied labour markets and unemployment.","Qp"),P(2,"Mercury","Mercury may refer to",0,{dis:1}),P(3,"Mercury (planet)","Mercury is the first planet from the Sun and the smallest in the Solar System, with craters.","Qt"),P(4,"Mercury (element)","Mercury is a chemical element, a silvery liquid metal used in thermometers.","Qt"),P(5,"Iceland","Iceland is an island country.","Qc"),P(6,"Iceland (disambiguation)","",0,{dis:1}),P(7,"Iceland (supermarket)","Iceland is a chain of supermarkets selling frozen food groceries.","Qo"),P(8,"Mira","Mira is a red giant star.","Qt"),P(9,"Mira (disambiguation)","",0,{dis:1}),P(10,"Inflation","Inflation is a rise in prices.","Qt"),P(11,"Broken","Broken is a page.","Qfail")],
 he:[P(21,"הולנד","הולנד היא מדינה באירופה.","Qc"),P(22,"ישראל","ישראל היא מדינה.","Qc"),P(23,"בנימין","דמות מקראית","Qp")]};
const redir={"UK of Ice":"Iceland"};
const T=(id)=>[{mainsnak:{snaktype:"value",datavalue:{value:{id}}},rank:"normal"}];
const claims={Qp:{P31:T("Q5"),P569:[{rank:"normal",mainsnak:{snaktype:"value",datavalue:{value:{time:"+1956-11-19T00:00:00Z",precision:11}}}}]},Qt:{P31:T("Q1")},Qo:{P159:T("Q9")},
 Qc:{P31:T("Q6256"),P36:T("Q1764"),P1082:[["+317351","+2014-07-00T00:00:00Z"],["+383726","+2023-01-01T00:00:00Z"]].map(([amount,time])=>({rank:"normal",mainsnak:{snaktype:"value",datavalue:{value:{amount}}},qualifiers:{P585:[{datavalue:{value:{time}}}]}})),P38:[{...T("Qold")[0],qualifiers:{P582:[{}]}},T("Q131473")[0]]}};
const labels={Q1764:"Reykjavík",Q131473:"Icelandic króna",Qold:"OLD"};
let urls=[];
const api=services(async u=>{urls.push(u);const U=new URL(u),q=U.searchParams;
 if(U.hostname.includes("nominatim"))return geo;
 if(U.hostname.includes("wikidata")){const ids=q.get("ids").split("|");if(ids[0]==="Qfail")throw new Error("down");return{entities:Object.fromEntries(ids.map(i=>[i,q.get("props")==="claims"?{claims:claims[i]}:{labels:{en:{value:labels[i]}}}]))}}
 const all=world[U.hostname.slice(0,2)];
 if(q.get("titles")){const t=q.get("titles").split("|"),r=t.filter(x=>redir[x]).map(x=>({from:x,to:redir[x]})),norm=t.filter(x=>x[0]!==x[0].toUpperCase()).map(x=>({from:x,to:x[0].toUpperCase()+x.slice(1)}));const to=t.map(x=>norm.find(m=>m.from===x)?.to||redir[x]||x);return{query:{redirects:r,normalized:norm,pages:[...new Set(to)].map(x=>all.find(p=>p.title===x)||{title:x,missing:true})}}}
 const s=q.get("gsrsearch").toLowerCase();return{query:{pages:all.filter(p=>p.title.toLowerCase().includes(s)).map((p,index)=>({...p,index}))}}});
const L=(text,around="",pageLang="en")=>lookup(api,{text,near:around,pageLang});let r;
r=await L("Dan Cohen","Dan Cohen fixed my kitchen sink on Tuesday.");ok("private namesake is not shown",r.state==="choose"&&!r.card&&!JSON.stringify(r).includes("upload"),r);
r=await L("Dan Cohen","Dan Cohen, the economist, wrote about unemployment.");ok("person with context",r.card?.kind==="person"&&r.card.facts[0][1]==="November 19, 1956",r);
r=await L("Mercury","Mercury has craters and circles the Sun faster than any planet in the solar system.");ok("mercury planet",r.card?.title==="Mercury (planet)"&&/planet/.test(r.note),r);
r=await L("Mercury","The thermometers held mercury, a silvery liquid metal.");ok("mercury element",r.card?.title==="Mercury (element)",r);
r=await L("Mercury","We talked about Mercury all evening.");ok("mercury unclear",r.state==="choose"&&r.options.length===2,r);
r=await L("Iceland","She moved to Iceland last spring.");ok("iceland country",r.card?.kind==="country",r);ok("facts",JSON.stringify(r.card.facts)==='[["Capital","Reykjavík"],["Population","383,726 (2023)"],["Currency","Icelandic króna"]]',r.card.facts);
r=await L("Iceland","The supermarkets selling frozen groceries, such as Iceland, raised prices of food.");ok("iceland shop",r.card?.title==="Iceland (supermarket)",r);
r=await L("Mira","Mira walked to the bench and opened her book.");ok("character is not a star",r.state==="choose",r);
r=await L("inflation","why");ok("term",r.card?.kind==="term",r);
r=await L("UK of Ice","");ok("redirect",r.card?.title==="Iceland",r);
r=await L("Zorblax");ok("none",r.state==="none",r);
r=await L("Broken","nothing");ok("facts fail, strict",r.state==="choose",r);
r=await L("בישראל");ok("he prefix",r.card?.title==="ישראל",r);r=await L("הולנד");ok("he no strip",r.card?.title==="הולנד",r);
r=await L("בנימין","בנימין הלך הביתה");ok("he person unclear",r.state==="choose",r);
urls=[];await L("Mercury","SECRETWORD in the paragraph");ok("surroundings stay here",!urls.join().includes("SECRETWORD")&&urls.length>0,urls);
r=await lookup(api,{text:"Dan Cohen",near:"Dan Cohen, who runs the bakery by the old pier, will close his shop early on Sunday afternoon.",around:"An economist wrote about unemployment and labour markets. Dan Cohen, who runs the bakery."});ok("namesake beside the famous one",r.state==="choose",r);
r=await lookup(api,{text:"Mercury",near:"Mercury is the smallest planet, covered with craters.",around:"thermometers metal liquid silvery chemical element. planet craters"});ok("the paragraph decides",r.card?.title==="Mercury (planet)",r);
r=await L("10 Downing Street, London");ok("an address stays with Wikipedia",r.state!=="card"&&!urls.some(u=>/openstreetmap/.test(u)),r);
console.log(`${n-bad}/${n} ok`);

const C=require('./core.js'),A=require('assert');
const S=(t,a='X')=>({title:t,artist:a});
const w=C.newWeb('t'); const go=(...l)=>{l.forEach(x=>C.append(w,S(x)));return C.push(w)};
A.equal(go('A','B','C').status,'saved');
A.equal(go('A','B').status,'redundant');           // pure navigation
A.equal(go('C','B','A').status,'saved');           // reverse is new
A.equal(go('X','B','Y').status,'saved');
const id=t=>C.findSong(w,S(t)).id, br=t=>C.branches(w,id(t)).map(b=>b.song.title).sort().join('');
A.equal(br('A'),'B'); A.equal(br('B'),'ACY'); A.equal(br('Y'),'');
A.equal(go('A','B','Y').status,'redundant');       // crossing paths is browsing
let r=go('A','B','C','Z'); A.equal(r.status,'saved'); A.equal(r.path.songs.length,4); A.equal(r.stepsAdded,1);
A.equal(Object.keys(w.songs).length,6);
C.append(w,S('A')); A.equal(C.append(w,S('A')),false); w.draft=[];
const k=(t,a)=>C.songKey(S(t,a));
A.equal(k('Heroes - 2017 Remaster','David Bowie'),k('“Heroes”','David Bowie'));
A.equal(k('Dreams (Live at X)','The Cure'),k('dreams','Cure'));
A.equal(k('Song (feat. Y)','Z feat. Y'),k('Song','Z'));
A.notEqual(k('Hurt','Johnny Cash'),k('Hurt','Nine Inch Nails'));
A.notEqual(k('Alive','P'),k('Live','P'));
A.notEqual(k('さくら','P'),k('花','P'));
A.equal(C.cleanTitle('(Everything I Do) I Do It for You'),'(Everything I Do) I Do It for You');
const [i]=C.importText(JSON.stringify(C.exportWeb(w)));
A.deepEqual(i.paths.map(p=>p.songs.map(x=>i.songs[x].title).join('')),w.paths.map(p=>p.songs.map(x=>w.songs[x].title).join('')));
A.equal(i.nextPath,w.nextPath); A.equal(C.importText(JSON.stringify(C.exportAll([w,i]))).length,2);
for(const b of ['{','{}','null','{"format":"songpath-web","songs":[],"paths":[{"songs":["q","r"]}]}']) A.throws(()=>C.importText(b));
let p=C.parsePlaylist('1. Dreams - Fleetwood Mac\nHurt by Johnny Cash\nA\nnope\n99 Problems - Jay-Z\nHeroes - 2017 Remaster - David Bowie','title',w);
A.equal(p[0].song.artist,'Fleetwood Mac');A.equal(p[1].song.title,'Hurt');A.equal(p[2].song.title,'A');A.ok(p[3].error);A.equal(p[4].song.title,'99 Problems');A.equal(k(p[5].song.title,'D'),k('Heroes','D'));
console.log('rules ok');
(async()=>{ if(!process.argv[2])return; for(const q of ['bohemian rhapsody queen','dreams fleetwood mac','running up that hill','hurt by johnny cash',"don't stop me now",'teardrop massive att','stand by me','dreams']){
 for(const wild of [false,true]){let d;for(let n=0;n<6;n++){const r=await fetch('https://musicbrainz.org/ws/2/recording?fmt=json&limit=100&query='+encodeURIComponent(C.mbQuery(q,wild)),{headers:{'User-Agent':'SongPathsPrototype/0.1 (concept prototype)'}});if(r.ok){d=await r.json();break} await new Promise(s=>setTimeout(s,1500))}
 await new Promise(s=>setTimeout(s,1100)); if(!d){console.log(q,'FAILED');break}
 if(d.count||wild){console.log('##',q,wild,d.count,C.rankResults(d,q).slice(0,4).map(s=>`${s.title} / ${s.artist} / ${s.album}`));break}}}})();
{const a=C.newWeb('A'),b=C.newWeb('B'),c=C.newWeb('C');const g=(w,...l)=>{l.forEach(x=>C.append(w,S(x)));return C.push(w)};
g(a,'P','Q','R');g(a,'R','S');g(b,'P','Q','R');g(b,'Z','q','Y');g(b,'Y','R','S');g(c,'S','P');
const before=JSON.stringify([a,b,c]),all=[a,b,c],u=C.union(all),m=C.combine(all,'M');
A.equal(JSON.stringify(all),before);A.equal(u.shared,4);A.equal(u.paths.length,5);A.equal(Object.keys(u.songs).length,6);
const next=(w,t)=>C.branches(w,C.findSong(w,S(t)).id).map(x=>x.song.title).sort().join('');
A.equal(next(u,'Q'),'RY');A.equal(next(u,'S'),'P');A.equal(next(m,'Q'),'RY');A.equal(new Set(u.paths.map(p=>p.name)).size,5);
const st=w=>w.paths.flatMap(p=>p.songs.slice(1).map((x,i)=>C.songKey(w.songs[p.songs[i]])+'>'+C.songKey(w.songs[x])));
const src=new Set(all.flatMap(st));for(const w of [u,m]){A.ok(st(w).every(x=>src.has(x)));A.equal(new Set(st(w)).size,src.size);}
A.equal(Object.keys(C.union([]).songs).length,0);
const gr=C.graph(u);A.equal(gr.nodes.length,6);A.equal(gr.edges.length,src.size);A.ok(gr.edges.every(e=>src.has(e.join('>'))));
// Pushing from a merged view: known steps save nothing; new ones go only to the chosen web.
['R','S','P'].forEach(x=>C.append(u,S(x)));A.equal(C.pushTo(u,a).status,'redundant');A.equal(JSON.stringify(all),before);
['Y','R','New'].forEach(x=>C.append(u,S(x)));const r=C.pushTo(u,a);A.equal(r.stepsAdded,1);A.equal(r.songsAdded,1);
A.equal(JSON.stringify([b,c]),JSON.stringify(JSON.parse(before).slice(1)));A.equal(next(a,'R'),'NewS');A.equal(Object.keys(a.songs).length,6);
A.ok(C.sameWeb(a,C.importText(JSON.stringify(C.exportWeb(a)))[0]));A.ok(!C.sameWeb(a,b));
A.equal(C.exportWeb(a).format,'orions-belt-web');for(const n of ['orions-belt','hypnosphere','songpath']){A.equal(C.importText(JSON.stringify({...C.exportWeb(a),format:n+'-web'})).length,1);A.equal(C.importText(JSON.stringify({format:n+'-backup',webs:[C.exportWeb(a)]})).length,1);}console.log('webs ok',u.paths.map(p=>p.name));}
{const read=f=>require('fs').readFileSync(__dirname+'/'+f,'utf8'),html=read('index.html'),win={},title=html.match(/<title>(.*?)<\/title>/)[1].replace(/&amp;/g,'&');
new Function('window','document',html.split('<script>')[1].split('</script>')[0])(win,{title});const s=win.SITE,m=JSON.parse(read('manifest.webmanifest'));
A.equal(m.name,title,'manifest.webmanifest: name should match <title>');A.equal(m.background_color,s.colors.background,'manifest.webmanifest: background_color should match the settings');
Object.entries(s.colors).forEach(([k,v])=>A.match(v,/^#[0-9a-f]{6}$/i,k+' should be a six-digit hex color'));
A.ok(s.lyricLines===undefined||Number.isInteger(s.lyricLines)&&s.lyricLines>=0,'lyricLines should be a whole number, 0 or more');
s.songs.forEach(x=>A.ok(x[0]&&x[1],'Every starter song needs a title and an artist'));
if(s.songs.length){const w=C.starterWeb(s.songs);A.equal(w.paths.length,1);A.equal(w.paths[0].songs.length,s.songs.length,'The same song is listed twice in a row');}console.log('settings ok');}
{const R=(trackName,artistName,plainLyrics,x)=>({trackName,artistName,plainLyrics,...x}),s=(title,artist)=>({title,artist}),p=(r,a,b)=>C.pickLyrics(r,s(a,b),2);
A.deepEqual(p([R('Song (Live)','The Band','[Verse]\na\n\nb\nc')],'Song','Band'),{lines:['a','b'],more:true});
A.equal(p([R('Song','Queen Latifah','a')],'Song','Queen'),null);A.equal(p([R('Other','Queen','a')],'Song','Queen'),null);A.equal(p(null,'Song','Queen'),null);
A.deepEqual(p([R('Box','REZZ, Someone','wrong'),R('Box','REZZ × Subtronics','right')],'Box','REZZ × Subtronics'),{lines:['right'],more:false});
A.deepEqual(p([R('Box','REZZ, Subtronics',null,{syncedLyrics:'[00:01.20] a\n[00:02.00] '})],'Box','REZZ × Subtronics'),{lines:['a'],more:false});
A.deepEqual(p([R('Song','A',null,{instrumental:true})],'Song','A'),{instrumental:true});console.log('lyrics ok');}
(async()=>{const Z=require('./zip.js'),b=async x=>new Uint8Array(await x.arrayBuffer()),f=[{name:'a.json',text:'{"x":"é★"}'},{name:'b.json',text:''}];
const z=await b(Z.make(f));A.ok(Z.isZip(z));A.deepEqual(await Z.read(z),f);A.deepEqual(await Z.read(await b(Z.make([]))),[]);
const bad=z.slice();bad[38]^=1;await A.rejects(Z.read(bad),/damaged/);await A.rejects(Z.read(z.slice(0,-30)),/damaged/);console.log('bundles ok');})().catch(e=>{console.error(e);process.exit(1)});

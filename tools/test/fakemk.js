window.__rate=8;(function(){let base=0,playing=false,since=0,authorized=false;const now=()=>playing?base+(performance.now()-since)/1000*window.__rate:base;window.__setRate=r=>{base=now();since=performance.now();window.__rate=r};const ls={};const fire=n=>(ls[n]||[]).forEach(f=>f());
const inst={get isAuthorized(){return authorized},storefrontId:'us',volume:1,get isPlaying(){return playing},get currentPlaybackTime(){return now()},
authorize(){authorized=true;window.__authorized=(window.__authorized||0)+1;return Promise.resolve('tok')},
setQueue(o){window.__loaded={videoId:o.song};base=0;playing=false;return Promise.resolve()},
play(){base=now();since=performance.now();playing=true;window.__plays=(window.__plays||0)+1;fire('playbackStateDidChange');return Promise.resolve()},
pause(){base=now();playing=false;fire('playbackStateDidChange')},
seekToTime(s){base=s;since=performance.now();window.__lastSeek=s;return Promise.resolve()},
addEventListener(n,f){(ls[n]=ls[n]||[]).push(f)}};
window.MusicKit={configure(){return Promise.resolve(inst)},getInstance(){return inst}};setTimeout(()=>document.dispatchEvent(new Event('musickitloaded')),20);})();

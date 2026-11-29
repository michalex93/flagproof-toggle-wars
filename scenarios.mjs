export const cases=Object.freeze({
  broken:{label:'Broken identity',a:25,b:25,observedB:5,changed:20,outcome:'BLOCK'},
  clean:{label:'Stable identity',a:25,b:25,observedB:25,changed:0,outcome:'PASS'},
  swap:{label:'Silent ID swap',a:25,b:25,observedB:25,changed:2,outcome:'BLOCK'},
  honest:{label:'Clean difference',a:25,b:5,observedB:5,changed:0,outcome:'PASS'},
});

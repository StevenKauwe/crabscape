let rustEvaluator=null;
export function useRustFormulaEvaluator(fn){rustEvaluator=fn;}
// Restricted expression language. Never evaluates JavaScript.
export function compileFormula(source,names){
 if(typeof source!=='string'||source.length>500)throw Error('Formula limit: 500 characters.');
 let at=0,nodes=0;const deps=new Set();
 const space=()=>{while(/\s/.test(source[at]||'')&&at<source.length)at++;};
 function parse(min=0,depth=0){if(depth>32||++nodes>200)throw Error('Formula is too complex.');space();let node;const ch=source[at];
 if(ch==='+'||ch==='-'){at++;node={op:'unary',sign:ch,value:parse(3,depth+1)};}
 else if(ch==='('){at++;node=parse(0,depth+1);space();if(source[at++]!==')')throw Error('Missing closing parenthesis.');}
 else if(ch==='['){const end=source.indexOf(']',++at);if(end<0)throw Error('Missing ] after column name.');const name=source.slice(at,end);if(!names.includes(name))throw Error(`Unknown source column: ${name}`);deps.add(name);at=end+1;node={op:'ref',name};}
 else{const n=/^(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/i.exec(source.slice(at));if(n){at+=n[0].length;const v=Number(n[0]);if(!Number.isFinite(v))throw Error('Use finite constants.');node={op:'number',v};}else{const f=/^[a-z]+/i.exec(source.slice(at));if(!f||!['min','max','abs','coalesce'].includes(f[0]))throw Error('Use numbers, [column names], + − * /, min, max, abs or coalesce.');const name=f[0];at+=name.length;space();if(source[at++]!=='(')throw Error('A function needs parentheses.');const args=[];while(true){args.push(parse(0,depth+1));space();if(source[at]===')'){at++;break;}if(source[at++]!==',')throw Error('Separate function arguments with commas.');}if(name==='abs'?args.length!==1:args.length!==2)throw Error(`${name} needs ${name==='abs'?'one':'two'} arguments.`);node={op:'call',name,args};}}
 while(true){space();const op=source[at],precedence=op==='+'||op==='-'?1:op==='*'||op==='/'?2:0;if(!precedence||precedence<min)break;at++;node={op,left:node,right:parse(precedence+1,depth+1)};}return node;}
 const tree=parse();space();if(at!==source.length)throw Error('Unexpected text in formula.');
 function evaluate(values){if(rustEvaluator)return rustEvaluator(tree,values);const number=v=>{if(v===''||v===null||v===undefined)return null;const n=Number(v);if(!Number.isFinite(n))throw Error('Formula inputs must be numeric.');return n;};const walk=n=>{if(n.op==='number')return n.v;if(n.op==='ref')return number(values[n.name]);if(n.op==='unary'){const v=walk(n.value);return v===null?null:n.sign==='-'?-v:v;}if(n.op==='call'){const a=walk(n.args[0]);if(n.name==='coalesce')return a===null?walk(n.args[1]):a;if(n.name==='abs')return a===null?null:Math.abs(a);const b=walk(n.args[1]);return a===null||b===null?null:Math[n.name](a,b);}const a=walk(n.left),b=walk(n.right);if(a===null||b===null)return null;if(n.op==='/'&&b===0)throw Error('Division by zero.');const out=n.op==='+'?a+b:n.op==='-'?a-b:n.op==='*'?a*b:a/b;if(!Number.isFinite(out))throw Error('Formula result is not finite.');return out;};return walk(tree);}
 return{dependencies:[...deps],evaluate};
}

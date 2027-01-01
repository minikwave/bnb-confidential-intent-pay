import {readFileSync} from 'node:fs';
import {evaluate,partnerConfig,checkRecord,Stop} from './engine.mjs';
const args=process.argv.slice(2);
try{
  if(!args.length){
    for(const mode of ['basic','advanced']){
      const result=await evaluate({mode,amount:'1',due:'1',source:'recorded'});
      console.log(JSON.stringify(result,null,2));
    }
  }else if(args[0]==='--fresh'&&args.length===4){
    const [,mode,amount,due]=args;
    // The CLI prints only the minimal review record for optional redirection.
    const result=await evaluate({mode,amount,due,source:'fresh',consent:true},partnerConfig());
    console.log(JSON.stringify(result.record,null,2));
  }else if(args[0]==='--verify'&&args.length===2){
    const ok=checkRecord(JSON.parse(readFileSync(args[1],'utf8').replace(/^\uFEFF/,'')));
    if(!ok)throw new Stop('RECORD_MISMATCH');
    console.log('Checksum and record shape match. Origin and payment remain unverified.');
  }else throw new Stop('USAGE: node reproduce.mjs [--fresh advanced 1 0.98 | --verify review.json]');
}catch(err){console.error(err instanceof Stop?err.message:'CHECK_FAILED');process.exitCode=1}

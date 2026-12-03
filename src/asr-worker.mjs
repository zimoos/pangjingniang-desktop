import {parentPort,workerData} from 'node:worker_threads';
import {createRequire} from 'node:module';
import {join} from 'node:path';
const require=createRequire(import.meta.url);const sherpa=require('sherpa-onnx-node');
const recognizer=new sherpa.OfflineRecognizer({featConfig:{sampleRate:16000,featureDim:80},modelConfig:{senseVoice:{model:join(workerData.modelDir,'model.int8.onnx'),language:'zh',useInverseTextNormalization:1},tokens:join(workerData.modelDir,'tokens.txt'),numThreads:2,provider:'cpu',debug:false}});
parentPort.postMessage({type:'ready'});
parentPort.on('message',({id,samples})=>{try{const stream=recognizer.createStream();stream.acceptWaveform({sampleRate:16000,samples:new Float32Array(samples)});recognizer.decode(stream);const r=recognizer.getResult(stream);parentPort.postMessage({id,text:r.text||''});}catch(e){parentPort.postMessage({id,error:e.message});}});

class WhaleCapture extends AudioWorkletProcessor{process(inputs){const v=inputs[0]?.[0];if(v)this.port.postMessage(v.slice());return true;}}registerProcessor('whale-capture',WhaleCapture);

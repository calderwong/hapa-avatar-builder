// AudioWorklet: continuous microphone capture, resampled to 24 kHz / 3200 frames.
// No recordings, network, timers or unbounded buffers in the audio thread.
class HaruCapture extends AudioWorkletProcessor {
  constructor(){super();this.frame=new Float32Array(3200);this.used=0;this.position=0;this.previous=0;}
  process(inputs,outputs){
    const input=inputs[0]?.[0];
    if(input){
      const ratio=sampleRate/24000;
      while(this.position<input.length){
        const i=Math.floor(this.position),fraction=this.position-i;
        const a=i<0?this.previous:input[i],b=input[Math.min(i+1,input.length-1)];
        this.frame[this.used++]=Math.max(-1,Math.min(1,a+(b-a)*fraction));
        if(this.used===3200){this.port.postMessage(this.frame,[this.frame.buffer]);this.frame=new Float32Array(3200);this.used=0;}
        this.position+=ratio;
      }
      this.position-=input.length;this.previous=input[input.length-1];
    }
    for(const output of outputs)for(const channel of output)channel.fill(0);
    return true;
  }
}
registerProcessor('hapa-haru-capture',HaruCapture);

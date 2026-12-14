const MAX_TRACKED=32;
export class RelayInputAcks {
  private sent=new Map<number,number>();
  private sample:number|null=null;

  reset(){
    this.sent.clear();this.sample=null;
  }

  mark(seq:number, now:number) {
    this.sent.set(seq,now);
    if(this.sent.size>MAX_TRACKED)this.sent.delete(this.sent.keys().next().value!);
  }

  receive(seq:number, now:number) {
    const start=this.sent.get(seq);
    for(const key of this.sent.keys())if(key<=seq)this.sent.delete(key);
    if(start===undefined||!Number.isFinite(now-start)||now<start||now-start>5000)return this.sample;
    const duration=now-start;
    this.sample=this.sample===null?duration:this.sample*.72+duration*.28;
    return Math.round(this.sample);
  }
}

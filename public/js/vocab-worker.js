import { collectWords } from './vocab-data.js';

self.onmessage = async ({data}) => {
  try {
    const {entries}=await collectWords(data);
    if(data.study){
      const {wordBank}=await import('./study-core.js');
      // Don't copy AI analysis, extra examples or notes to the UI thread.
      const bank=wordBank(entries,data.notes).map(({t,k,r,meaning,starred,mistake,starter,examples})=>{
        const ex=examples?.find(x=>x.form && x.text?.includes(x.form) && x.text!==x.form) || examples?.[0];
        return {t,k,r,meaning,starred,mistake,starter,examples:ex?[ex]:[]};
      });
      self.postMessage({bank});
    }else self.postMessage({entries});
  }
  catch (error) { self.postMessage({error: error.message}); }
};

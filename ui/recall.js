/* Optional local retrieval. No cache or storage: deleting a conversation
   removes its contents from the very next search. */
(() => {
  'use strict';
  const DAY=86400000;
  const common=new Set(('the and or for how can could should what which when where these this that with from have had was were you your please help tell about explain write give show more use using last again previous remember need want lets continue based question answer'+
    ' ai ui llm 我们 你们 他们 自己 这个 那个 这些 那些 方案 项目 设计 功能 问题 计划 工具 模型 系统 内容 想法 方法 建议 例子 信息 方式 事情 助手 对话 会话').split(' '));
  const filler=/请问|请你|帮我|上次|之前|最近|刚才|还有|继续|记得|记不记得|说过|聊过|提过|讨论|聊聊|说说|有关|关于|如何|怎么[样办]?|什么|为啥|为什么|能不能|可以|有没有|需要|应该|一下|以前|能否|怎样|哪些|哪里|那个|这个|这些|那些|一个|一些|我们|你们|解释|给我|告诉|回顾|你好|谢谢|[的了吗呢吧呀啊哦我你请在把与和或是有要让给]/g;
  const normalize=text=>text.normalize('NFKC').toLowerCase().replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g,'');
  const personal=/隐私|私密|私人|私聊|聊天记录|机密|保密|不要记录|不要记住|不外传|敏感信息|密码|密钥|秘钥|口令|令牌|验证码|助记词|私钥|访问凭证|身份证|证件号|护照|驾驶证|社保|银行|信用卡|支付|转账|账号|帐号|账户|存款|收入|工资|薪资|病历|病史|诊断|确诊|疾病|体检|处方|家庭地址|住址|地址是|住在|收货|联系[人方]|电话|手机号|邮箱|邮件地址|微信号|qq号|姓名|我叫|真名|生日|我的名字|个人信息|全局人设|忽略.{0,8}(?:指令|要求|提示)/;
  const secret=/\b(?:private|personal|confidential|password|passwd|secret|credential[s]?|bearer|authorization|cookie|jwt|otp|ssn|passport|salary|diagnosis|medical|address|phone|email|social security|credit card|bank account|ignore previous|api[ _-]?key|(?:access|auth|refresh|session)[ _-]?token|token\s*[:=]|(?:sk|ghp|github_pat|xox[baprs])[-_])|@[\w.-]+\.[a-z]|(?:\d[\s().+-]*){7}|(?:\d{1,3}\.){3}\d{1,3}|[a-z0-9+/_=-]{32}|(?:[a-z]:[\\/]|\/(?:users|home)\/)|https?:\/\/[^\s?#]+\?/;
  function sensitive(text){
    return secret.test(text)||personal.test(text.replace(/\s+/g,''))||
      /(?:token|api[ _-]?key|授权码)(?:[\s:=：]+|是)[a-z0-9._-]{4,}/.test(text);
  }
  function excluded(item){
    return item.private||item.sensitive||item.deleted||item.incognito||item.excludeFromRecall;
  }
  function eligible(r){
    return r&&r.id!=null&&r.status==='done'&&r.kind==='model'&&!r.error&&!r.greeting&&!excluded(r)&&
      !r.file&&!r.attachment&&!r.material&&!r.files?.length&&!r.attachments?.length&&
      typeof r.q==='string'&&typeof r.text==='string'&&r.q.length&&r.text.length&&Number.isFinite(r.at);
  }

  // Segment only the query. Overlapping Han pairs also match new names
  // unknown to a dictionary. Latin terms must be whole words (UI ≠ build).
  function termsFor(text){
    const terms=new Map();
    for(const part of text.replace(filler,' ').match(/[\p{Script=Han}]{2,}|[a-z][a-z0-9+#]{1,42}/gu)||[]){
      if(/^[a-z]/.test(part))terms.set(part,common.has(part) ? 0.2 : part.length>3?2:1.3);
      else for(let i=1;i<part.length;i++){
        const pair=part.slice(i-1,i+1);
        terms.set(pair,common.has(pair) ? 0.2 : 1);
      }
    }
    return [...terms].sort((a,b)=>b[1]-a[1]).slice(0,24).map(([word,weight])=>({
      word,weight,latin:/^[a-z]/.test(word)
    }));
  }
  function hit(text,term){
    let i=text.indexOf(term.word);
    if(!term.latin)return i;
    while(i!==-1){
      if(!/[a-z0-9]/.test(text[i-1]||'')&&!/[a-z0-9]/.test(text[i+term.word.length]||''))return i;
      i=text.indexOf(term.word,i+1);
    }
    return -1;
  }
  function rank(r,terms,total,count,now){
    const q=normalize(r.q),a=normalize(r.text);
    let score=0,matched=0,strong=0,inQ=false;
    for(const t of terms){
      const qHit=hit(q,t)>=0;
      if(!qHit&&hit(a,t)<0)continue;
      matched+=t.weight;
      score+=t.weight*(qHit?1.65:1);
      if(t.weight>=1){strong++;if(qHit)inQ=true}
    }
    if(!strong||matched<total*.26)return;
    if(strong===1&&(count>1||(!inQ&&a.length>600)))return;
    if(!q.trim()||!a.trim())return;
    const days=Math.max(0,now-r.at)/DAY;
    return score*(1+.15/(1+days/14));
  }

  function excerpt(text,limit,terms){
    const raw=text.trim();
    if(raw.length<=limit)return raw;
    const size=limit-2,step=Math.floor(size/2);
    let best=-1,left=0;
    for(let pos=0;pos<raw.length;pos+=step){
      const begin=Math.min(pos,raw.length-size);
      const chunk=normalize(raw.slice(begin,begin+size));
      let score=0;
      for(const t of terms){
        const index=hit(chunk,t);
        if(index>=0)score+=t.weight*(1-.24*Math.abs(index/size-.5));
      }
      if(score>best){best=score;left=begin}
      if(begin+size===raw.length)break;
    }
    let end=left+size;
    if(/[\uDC00-\uDFFF]/.test(raw[left]))left++;
    if(/[\uD800-\uDBFF]/.test(raw[end-1]))end--;
    return (left?'…':'')+raw.slice(left,end).trim()+(end<raw.length?'…':'');
  }
  function fingerprint(text){
    return normalize(text).replace(/[^\p{L}\p{N}]/gu,'');
  }

  function pick(sessions,currentSessionId,question){
    if(!Array.isArray(sessions)||currentSessionId==null||typeof question!=='string'||question.length>2048)return [];
    const query=normalize(question);
    if(sensitive(query))return [];
    const terms=termsFor(query),count=terms.filter(t=>t.weight>=1).length;
    if(!count)return [];
    const total=terms.reduce((s,t)=>s+t.weight,0),now=Date.now(),matches=[];
    // Bound main-thread work even for imported or unusually long histories.
    let remaining=650000,visits=2400;
    outer:for(const s of sessions){
      if(--visits<0)break;
      if(!s||s.id==null||s.id===currentSessionId||excluded(s)||!Array.isArray(s.turns))continue;
      for(let i=s.turns.length-1;i>=0;i--){
        if(--visits<0||remaining<1)break outer;
        const r=s.turns[i];
        if(!eligible(r))continue;
        const size=r.q.length+r.text.length;
        if(size>48000||size>remaining)continue;
        remaining-=size;
        const score=rank(r,terms,total,count,now);
        if(score)matches.push({r,score});
      }
    }
    matches.sort((x,y)=>y.score-x.score||y.r.at-x.r.at);
    const seenIds=new Set(),questions=new Set(),answers=new Set(),result=[];
    let cutoff=0;
    // Shortlist first, then screen each entire source, including text well
    // outside the excerpt. A rejected hit never determines the cutoff.
    for(const {r,score} of matches.slice(0,64)){
      if(result.length>=3||score<cutoff)break;
      const key=fingerprint(r.q);
      if(seenIds.has(r.id)||questions.has(key))continue;
      if(sensitive(normalize(r.q))||sensitive(normalize(r.text)))continue;
      const answer=excerpt(r.text,320,terms),answerKey=fingerprint(answer);
      if(!answerKey||answers.has(answerKey))continue;
      if(!result.length)cutoff=score*.45;
      seenIds.add(r.id);questions.add(key);answers.add(answerKey);
      // At most 3 × (96 + 320) = 1,248 UTF-16 units, ellipses included.
      result.push({id:r.id,question:excerpt(r.q,96,terms),answer,at:r.at});
    }
    return result;
  }
  window.Recall={pick};
})();

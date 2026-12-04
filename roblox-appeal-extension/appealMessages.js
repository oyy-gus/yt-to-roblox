(() => {
  const REASON_RULES = [
    {
      key: 'disruptive_audio',
      match: /disruptive\s*audio/i,
      messages: [
        'This audio is just a normal music track and does not contain any loud, distorted, or disruptive sounds. It has nothing to do with disruptive audio and was only uploaded as regular background music. Please review and restore it.',
        'I uploaded this file as standard background music for listening. There are no ear-piercing noises, screaming, or bypassed loud audio inside it. Please reconsider this removal.',
        'This track is a regular song with normal volume levels and clean playback. It is not meant to disturb anyone and has no connection to disruptive audio. Kindly review it again.',
        'Please take another look at this audio. It is simply a normal music piece with balanced volume, not a loud or annoying sound effect. Thank you for reviewing.',
        'This audio has nothing to do with disruptive or bypassed loud audio. It is just an ordinary song intended for normal background use. I kindly ask for it to be restored.',
        'I believe this was flagged by mistake. The file is a standard music track with normal audio levels and contains no disruptive noise at all. Please review and approve it.',
        'There are no loud glitches, static bursts, or ear-rape elements in this upload. It is just a calm, normal song for background use. Please review it again.',
        'This song plays at a normal, comfortable volume from start to finish. It was wrongly flagged as disruptive audio. I kindly ask for a re-review.',
        'I only uploaded this audio as regular music. It does not contain screeching, distortion, or any sound meant to bother players. Please restore it.',
        'Kindly check this audio file once more. It is a clean, standard music track and has nothing to do with disruptive sound effects.',
        'This upload is an ordinary song with normal mastering and no harsh or loud spikes. Please reconsider the moderation decision.',
        'I am appealing because this track is just normal background music, not disruptive audio. Everything in the file sounds clean and balanced.',
        'No loud or harmful audio is present in this track. It is simply a regular music file meant for normal listening. Thank you for looking into it.',
        'Please review this song again. It was uploaded for standard background music use and does not cause any audio disruption.',
        'This file contains normal music only and has no relation to disruptive or ear-piercing audio. I respectfully ask for it to be restored.'
      ]
    },
    {
      key: 'swearing_profanity',
      match: /swearing|profanity|inappropriate\s*language|vulgar/i,
      messages: [
        'This is a clean music track and does not contain swearing, profanity, or offensive language. It has nothing to do with that reason. Please review this audio again and restore it.',
        'I believe this audio was flagged in error. There are no curse words or vulgar lyrics in this song, and it was only uploaded as normal music. Kindly review it.',
        'This track has nothing to do with profanity or inappropriate language. It is just a regular song meant for background listening. Please take another look and restore it.',
        'There is no swearing or offensive speech in this audio file. It is a normal music track intended for safe everyday listening. Thank you for reviewing my appeal.',
        'Please reconsider this moderation action. This audio does not include profanity or bad language and is simply a standard music track.',
        'This song was uploaded only as regular background music and contains no inappropriate words or swearing. I kindly ask for a second review.',
        'I checked this track and it contains no bad words or vulgar language at all. It seems to have been flagged by mistake. Please restore it.',
        'There are no profane lyrics or inappropriate phrases in this audio. It is just a normal song for background use. Thank you for checking again.',
        'Kindly review this audio once more. It does not use any swearing or offensive words and is safe for general listening.',
        'This upload has nothing to do with profanity. It is a regular music piece with no offensive speech. Please consider restoring it.',
        'I am appealing this removal because the audio contains no curse words or inappropriate language. It is just normal background music.',
        'Please take another listen to this track. There is no swearing or vulgarity in it, and it was only meant as regular music.',
        'This audio file is clean and does not include any profanity or disrespectful language. I respectfully request a re-review.',
        'The moderation reason does not match this audio, as there are no swear words or inappropriate terms anywhere in the song.',
        'It is just a standard music track without any profanity. I kindly ask for this moderation decision to be overturned.'
      ]
    },
    {
      key: 'illegal_regulated',
      match: /illegal|regulated\s*content|drugs|weapon/i,
      messages: [
        'This audio is only a regular music track for background listening and has nothing to do with illegal or regulated content. There is no harmful or illegal message intended. Please review and restore it.',
        'I believe this removal was a mistake. The audio is just a normal song and does not promote, describe, or relate to any illegal or regulated goods. Kindly review it again.',
        'This track has no connection to illegal activities or regulated items. It was uploaded strictly as ordinary background music. Please reconsider and restore it.',
        'There is nothing illegal or regulated in this audio file. It is simply a regular music piece with no harmful intent. Thank you for taking another look.',
        'Please review this audio again. It is just a standard song for background use and has nothing to do with illegal or regulated content.',
        'This upload is a normal music track and does not reference or encourage anything illegal or regulated. I kindly request that it be restored.',
        'I only uploaded this as regular background music. It does not talk about or promote drugs, weapons, or anything illegal. Please re-check it.',
        'Kindly reconsider this action. The song has no relation to illegal or regulated topics and is purely normal music.',
        'There is no mention or promotion of illegal substances or regulated items in this track. It is just an ordinary song.',
        'Please take another look at this file. It is harmless background music and does not involve any illegal or regulated content.',
        'This audio was wrongly flagged. It is a regular music track with no illegal themes or references whatsoever.',
        'I am requesting a review because this song has nothing to do with illegal or regulated matters. It is simply normal music.',
        'No illegal activity or regulated material is referenced in this audio. It was uploaded solely for normal listening.',
        'This track is safe and purely musical, with zero connection to illegal or regulated content. Thank you for reviewing.',
        'Please restore this audio, as it is just a standard song and does not promote or relate to anything illegal.'
      ]
    },
    {
      key: 'suicide_self_harm',
      match: /suicide|self[\s-]*harm/i,
      messages: [
        'This audio is just a regular music track and has nothing to do with suicide or self-harm. It does not promote or encourage any harm. Please review this audio again and restore it.',
        'I believe this audio was flagged by mistake. It is simply an ordinary song and contains no content related to self-harm or suicide. Kindly review it.',
        'This track has no connection to suicide or self-harm in any way. It was uploaded purely as normal background music. Please take another look and restore it.',
        'There is no harmful message or reference to self-harm in this audio. It is just a regular music track for listening. Thank you for reviewing.',
        'Please reconsider this decision. The audio is a standard song and does not promote, depict, or relate to suicide or self-harm.',
        'This audio file is only normal music and has nothing to do with self-harm. I kindly ask for a re-review so it can be restored.',
        'Kindly check this song again. It contains no depressing, harmful, or self-harm-related content and is just normal background music.',
        'There is nothing in this track that encourages or mentions suicide or self-harm. It was flagged in error. Please restore it.',
        'This upload is purely a regular song for background listening and has zero relation to self-harm topics.',
        'I am appealing because this music track does not reference, promote, or depict self-harm or suicide at all.',
        'Please take another listen. This audio is harmless background music and has nothing to do with self-harm.',
        'No self-harm or dangerous themes are present in this audio file. It is simply a normal song. Thank you for your time.',
        'This track was uploaded for regular music listening and is completely unrelated to suicide or self-harm. Kindly review it.',
        'I respectfully ask for a second review, as this audio is just ordinary music and contains no self-harm content.',
        'The flagged reason does not apply to this song; it is just a normal music track with no harmful message.'
      ]
    },
    {
      key: 'copyright_ip',
      match: /copyright|intellectual\s*property|dmca/i,
      messages: [
        'This audio was uploaded for personal and game background music use and is not intended to infringe on any copyright or intellectual property. Please review this decision.',
        'I did not intend to violate any copyright rules with this upload. It was only meant for personal background listening. Kindly review this case again.',
        'This track was uploaded strictly for personal/in-game background use without any commercial intent. Please reconsider this moderation action.',
        'Please take another look at this audio. There was no intention to infringe on anyone’s intellectual property, and it is only used as background music.',
        'I kindly ask for a review of this removal. This audio was uploaded only for personal background use and not for redistribution or commercial gain.',
        'This file was meant solely for personal listening and background ambiance, with no intent to infringe any rights. Please review it again.',
        'I am appealing this action because the audio was not uploaded for commercial use or copyright infringement. Kindly reconsider.',
        'Please review this upload again. It was intended purely as background music for personal use and not to violate intellectual property.',
        'There was no intention to misuse anyone’s work. This audio was uploaded only for regular background listening.',
        'Kindly take another look at this track. It is only used as personal background music without any commercial purpose.',
        'I respectfully request a re-review, as this upload was not meant to infringe on copyright or intellectual property.',
        'This audio is only for personal background playback and was never intended for commercial distribution. Thank you for reviewing.',
        'Please reconsider this decision; the track was uploaded strictly for private/background listening use.',
        'I did not mean to infringe any rights with this file. It was uploaded only as background music. Kindly review again.',
        'This upload has no commercial intent and was only meant for personal background music use. Please review and restore if possible.'
      ]
    },
    {
      key: 'sexual_adult',
      match: /sexual|adult|nudity/i,
      messages: [
        'This audio is a normal music track and does not contain any sexual or adult content. It has nothing to do with that reason. Please review and restore it.',
        'I believe this song was flagged by mistake. There are no sexual themes or adult content in this audio file. Kindly review it again.',
        'This track has nothing to do with sexual or adult material. It is just an ordinary song uploaded for background listening. Please reconsider.',
        'There is no adult or suggestive content in this audio. It is simply a standard music track suitable for general listening. Thank you for reviewing.',
        'Please take another look at this audio. It is regular background music and has no connection to sexual or adult content.',
        'Kindly review this file again. There are no explicit, sexual, or adult lyrics anywhere in this song.',
        'This upload is a clean, standard music track and does not contain any sexual references or adult themes.',
        'I am appealing because this track has nothing to do with adult or sexual content. It is just regular music.',
        'No explicit or suggestive audio is present in this file. It was only uploaded as normal background music.',
        'Please reconsider this removal, as the song contains no sexual or adult themes whatsoever.',
        'This audio is safe for general audiences and has no relation to sexual or adult material. Thank you for checking.',
        'I respectfully ask for a second look. This song is ordinary background music with zero adult content.',
        'There is nothing inappropriate or sexual in this track. It seems to have been flagged by mistake.',
        'This audio file is purely normal music and does not include any adult or explicit themes. Kindly restore it.',
        'The moderation reason does not fit this song, as it contains no sexual or adult content at all.'
      ]
    },
    {
      key: 'harassment_hate',
      match: /harassment|bullying|hate\s*speech|discriminat/i,
      messages: [
        'This audio is just a regular music track and does not contain harassment, bullying, or hate speech. It has nothing to do with that reason. Please review and restore it.',
        'I believe this was flagged in error. The track is a normal song and does not target, insult, or harass anyone. Kindly review it again.',
        'This audio has no connection to bullying or hate speech. It was uploaded purely as ordinary background music. Please reconsider this removal.',
        'There is no hateful or harassing content in this audio file. It is simply a regular music piece for listening. Thank you for reviewing.',
        'Please review this audio again. It is a normal song and does not promote hate, discrimination, or harassment in any way.',
        'Kindly take another look at this track. It does not insult, attack, or discriminate against any person or group.',
        'This upload is only standard background music and contains no bullying or hateful speech whatsoever.',
        'I am appealing because there is no harassment or hate speech in this song. It is just normal music.',
        'No offensive, hateful, or harassing words are in this audio file. Please reconsider and restore it.',
        'This track has nothing to do with harassment or hate speech. It was uploaded solely for normal listening.',
        'Please check this song again. It is completely respectful and contains no bullying or discriminatory content.',
        'I respectfully request a re-review, as this audio is just regular music with no hateful or harassing intent.',
        'There is nothing targeting or harassing anyone in this audio. It appears to have been flagged by mistake.',
        'This audio file is ordinary music and does not promote hate or bullying in any form. Thank you for reviewing.',
        'The flagged reason does not match this track, because it contains no harassment or hate speech at all.'
      ]
    },
    {
      key: 'spam_misleading',
      match: /spam|scam|misleading/i,
      messages: [
        'This audio is a genuine music track for background use and is not spam or misleading content. Please review and restore it.',
        'I believe this audio was flagged by mistake. It is a real song uploaded for normal listening, not spam or a scam. Kindly review it again.',
        'This track has nothing to do with spam or misleading behavior. It is simply regular background music. Please reconsider this decision.',
        'There is nothing deceptive or spammy about this audio file. It is just an ordinary music track. Thank you for taking another look.',
        'Please review this upload again. It is a standard song for background listening and has no connection to spam.',
        'Kindly check this audio once more. It is a real music file and is not meant to mislead or spam anyone.',
        'This upload is just normal background music and does not contain any scam or deceptive content.',
        'I am appealing because this track is a legitimate song, not spam or misleading audio. Please restore it.',
        'No spam, scam, or deceptive elements exist in this file. It is simply regular music for listening.',
        'Please reconsider this removal; the audio is an ordinary song with no misleading intent.',
        'This audio file is genuine music and has nothing to do with spam or scams. Thank you for reviewing.',
        'I respectfully ask for a second review, as this track is just normal background music and not spam.',
        'There is nothing misleading about this upload. It is a standard song intended for normal playback.',
        'This track was wrongly flagged as spam. It is simply an everyday music file. Kindly restore it.',
        'The audio contains normal music only and is completely unrelated to spam or misleading behavior.'
      ]
    }
  ];

  const GENERIC_WITH_REASON = [
    (r) => `This audio is just a normal music track and has nothing to do with "${r}". It was only uploaded as regular background music. Please review and restore it.`,
    (r) => `I believe this audio was flagged by mistake for "${r}". It is simply an ordinary song for background listening. Kindly review it again.`,
    (r) => `This track has no connection to "${r}". It is a regular music file with no harmful intent. Please reconsider and restore it.`,
    (r) => `Please take another look at this upload. This audio is just standard music and does not relate to "${r}" in any way.`,
    (r) => `This song was uploaded only for normal background listening and has nothing to do with "${r}". I kindly ask for a second review.`,
    (r) => `There is nothing in this audio file related to "${r}". It is simply a normal music track. Thank you for reviewing.`,
    (r) => `Kindly reconsider this removal. The audio is ordinary background music and does not match the reason "${r}".`,
    (r) => `I am appealing because this track is just regular music and has zero relation to "${r}". Please restore it.`,
    (r) => `Please check this audio again. It was uploaded solely as normal music and contains nothing connected to "${r}".`,
    (r) => `This file is a standard song for listening and has no link to "${r}". I respectfully request a re-review.`,
    (r) => `No content related to "${r}" is present in this audio. It is just a normal music track. Kindly review it.`,
    (r) => `I believe this was flagged in error under "${r}". The audio is harmless background music. Please take another look.`,
    (r) => `This audio is purely normal music and does not involve "${r}" in any way. Thank you for your time.`,
    (r) => `The reason "${r}" does not apply to this upload, as it is simply a regular song for background use.`,
    (r) => `I kindly ask for this track to be restored, because it is normal music and completely unrelated to "${r}".`
  ];

  const GENERIC_NO_REASON = [
    'This audio is just a normal music track uploaded for regular background use and does not violate community standards. Please review and restore it.',
    'I believe this audio was flagged by mistake. It is simply an ordinary song for background listening. Kindly review it again.',
    'This track is a regular song with no harmful content and was only uploaded as background music. Please reconsider and restore it.',
    'Please take another look at this audio. It is standard music intended for normal listening and follows the rules.',
    'This audio file is just regular music and does not break any community guidelines. I kindly ask for it to be restored.',
    'Kindly review this upload again. It is a harmless music track meant only for normal background playback.',
    'There is no rule-breaking content in this audio file. It is simply a standard song. Thank you for reviewing.',
    'I am appealing this decision because the audio is just ordinary music and safe for general listening.',
    'Please reconsider this removal. The track is a normal song uploaded for background listening only.',
    'No harmful or inappropriate material is in this file. It is just regular music. Kindly restore it.',
    'I respectfully request a second review, as this audio is a standard song and follows community guidelines.',
    'This upload was flagged in error. It is purely normal background music with no harmful intent.',
    'Please check this audio once more. It is a clean, regular song meant for everyday listening.',
    'This track is ordinary music and does not violate any platform rules. Thank you for looking into it.',
    'I kindly ask for this audio to be restored, as it is simply normal background music.'
  ];

  function shuffleCopy(arr) {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  const shuffledPools = new Map();
  const rotationCounters = new Map();

  function pickNext(key, originalPool) {
    if (!shuffledPools.has(key)) {
      shuffledPools.set(key, shuffleCopy(originalPool));
    }
    const pool = shuffledPools.get(key);
    const idx = rotationCounters.get(key) || 0;
    if (idx > 0 && idx % pool.length === 0) {
      shuffledPools.set(key, shuffleCopy(originalPool));
    }
    const activePool = shuffledPools.get(key);
    rotationCounters.set(key, idx + 1);
    return activePool[idx % activePool.length];
  }

  function buildAppealMessage(reasonText) {
    const cleanReason = String(reasonText || '').trim();
    for (const rule of REASON_RULES) {
      if (rule.match.test(cleanReason)) {
        return pickNext(rule.key, rule.messages);
      }
    }
    if (cleanReason) {
      const builder = pickNext(`generic:${cleanReason.toLowerCase()}`, GENERIC_WITH_REASON);
      return builder(cleanReason);
    }
    return pickNext('generic:empty', GENERIC_NO_REASON);
  }

  window.__robloxAutoAppeal = window.__robloxAutoAppeal || {};
  window.__robloxAutoAppeal.buildAppealMessage = buildAppealMessage;
})();

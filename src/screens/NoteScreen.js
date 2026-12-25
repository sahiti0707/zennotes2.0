import React, { useState, useRef, useCallback, useEffect } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView,
  TextInput, Alert, Modal, Pressable, Linking, ActivityIndicator,
  KeyboardAvoidingView, Platform, Image, Share,
} from 'react-native';
import Slider from '@react-native-community/slider';
import { Audio } from 'expo-av';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { useTheme } from '../hooks/useTheme';
import { useStorage } from '../hooks/useStorage';

const GROQ_API   = 'https://api.groq.com/openai/v1/chat/completions';
const GROQ_KEY   = process.env.EXPO_PUBLIC_GROQ_API_KEY || '';
const GROQ_MODEL = process.env.EXPO_PUBLIC_GROQ_MODEL || 'llama-3.3-70b-specdec';
const TABS       = ['Note', 'Transcript', 'Summary', 'Sources', 'Outline', 'Note Summary'];

// ── helpers ────────────────────────────────────────────────────
const fmtTime = (ms) => { const s=Math.floor((ms||0)/1000); return `${String(Math.floor(s/60)).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`; };
const fmtSize = (b) => b>1048576?`${(b/1048576).toFixed(1)} MB`:b>1024?`${(b/1024).toFixed(0)} KB`:`${b} B`;
const isImg   = m => m && (m.startsWith('image/') || /\.(jpg|jpeg|png|gif|webp)$/i.test(m));
const isAudio = m => m && (m.startsWith('audio/') || /\.(mp3|m4a|wav|ogg|aac)$/i.test(m));
const isVideo = m => m && (m.startsWith('video/') || /\.(mp4|mov|avi|mkv)$/i.test(m));

const typeLabel = (m) => {
  if (!m) return 'File';
  if (isImg(m)) return 'IMG'; if (isAudio(m)) return 'AUD';
  if (isVideo(m)) return 'VID';
  if (m.includes('pdf')) return 'PDF'; if (m.includes('word')||m.includes('doc')) return 'DOC';
  if (m.includes('sheet')||m.includes('excel')||m.includes('csv')) return 'XLS';
  return 'FILE';
};

// ── Inline markdown renderer (bold, italic, math) ────────────────
// Tokenizes **bold**, *italic*, $$math$$, $math$, \(...\), \[...\] into styled Text components
const renderRichText = (text, style, theme) => {
  const tokens = [];
  let i = 0;
  let current = '';

  const flush = () => {
    if (current) {
      tokens.push({ type: 'text', content: current });
      current = '';
    }
  };

  while (i < text.length) {
    // $$math$$ (display math)
    if (text.slice(i, i + 2) === '$$') {
      flush();
      const end = text.indexOf('$$', i + 2);
      if (end === -1) { current += text.slice(i); break; }
      tokens.push({ type: 'math', content: text.slice(i + 2, end) });
      i = end + 2;
      continue;
    }
    // \[...\] (display math LaTeX)
    if (text.slice(i, i + 2) === '\\[') {
      flush();
      const end = text.indexOf('\\]', i + 2);
      if (end === -1) { current += text.slice(i); break; }
      tokens.push({ type: 'math', content: text.slice(i + 2, end) });
      i = end + 2;
      continue;
    }
    // $math$ (inline math)
    if (text[i] === '$' && text[i + 1] !== '$') {
      flush();
      const end = text.indexOf('$', i + 1);
      if (end === -1) { current += text.slice(i); break; }
      tokens.push({ type: 'math', content: text.slice(i + 1, end) });
      i = end + 1;
      continue;
    }
    // \(...\) (inline math LaTeX)
    if (text.slice(i, i + 2) === '\\(') {
      flush();
      const end = text.indexOf('\\)', i + 2);
      if (end === -1) { current += text.slice(i); break; }
      tokens.push({ type: 'math', content: text.slice(i + 2, end) });
      i = end + 2;
      continue;
    }
    // **bold**
    if (text.slice(i, i + 2) === '**') {
      flush();
      const end = text.indexOf('**', i + 2);
      if (end === -1) { current += text.slice(i); break; }
      tokens.push({ type: 'bold', content: text.slice(i + 2, end) });
      i = end + 2;
      continue;
    }
    // *italic*
    if (text[i] === '*') {
      flush();
      const end = text.indexOf('*', i + 1);
      if (end === -1) { current += text.slice(i); break; }
      tokens.push({ type: 'italic', content: text.slice(i + 1, end) });
      i = end + 1;
      continue;
    }
    current += text[i];
    i++;
  }
  flush();

  return tokens.map((token, idx) => {
    switch (token.type) {
      case 'bold':
        return <Text key={idx} style={[style, { fontWeight: '700' }]}>{token.content}</Text>;
      case 'italic':
        return <Text key={idx} style={[style, { fontStyle: 'italic' }]}>{token.content}</Text>;
      case 'math':
        return (
          <Text key={idx} style={[style, { fontFamily: 'monospace', fontSize: 12, backgroundColor: theme.accentBg, borderRadius: 4, paddingHorizontal: 4, paddingVertical: 2, color: theme.accent }]}>
            {token.content}
          </Text>
        );
      default:
        return <Text key={idx} style={style}>{token.content}</Text>;
    }
  });
};

// ── MediaPlayer ─────────────────────────────────────────────────
function MediaPlayer({ uri, name, bookmarks=[], onBookmark, theme }) {
  const [playing, setPlaying] = useState(false);
  const [pos, setPos]         = useState(0);
  const [dur, setDur]         = useState(0);
  const [seeking, setSeeking] = useState(false);
  const soundRef = useRef(null);
  const p = pStyles(theme);

  useEffect(() => () => { soundRef.current?.unloadAsync().catch(()=>{}); }, []);

  const ensureLoaded = async () => {
    await Audio.setAudioModeAsync({
      allowsRecordingIOS: false,
      playsInSilentModeIOS: true,
      shouldDuckAndroid: true,
      playThroughEarpieceAndroid: false,
    });
    if (soundRef.current) return;
    const { sound } = await Audio.Sound.createAsync(
      { uri },
      { shouldPlay: false, progressUpdateIntervalMillis: 100 }
    );
    soundRef.current = sound;
    sound.setOnPlaybackStatusUpdate(st => {
      if (!st.isLoaded) return;
      if (!seeking) {
        setPos(st.positionMillis || 0);
        setDur(st.durationMillis || 0);
        setPlaying(st.isPlaying || false);
      }
      if (st.didJustFinish) { sound.setPositionAsync(0); setPlaying(false); setPos(0); }
    });
  };

  const toggle = async () => {
    try {
      await ensureLoaded();
      if (playing) await soundRef.current.pauseAsync(); else await soundRef.current.playAsync();
    } catch(e) { Alert.alert('Playback error', e.message); }
  };
  const onSeekDone = async (val) => {
    setSeeking(false);
    try { await ensureLoaded(); await soundRef.current.setPositionAsync(val); } catch(_) {}
  };
  const jumpTo = async (ms) => {
    try { await ensureLoaded(); await soundRef.current.setPositionAsync(ms); setPos(ms); } catch(_) {}
  };

  return (
    <View style={p.wrap}>
      <View style={p.row}>
        <TouchableOpacity style={p.playBtn} onPress={toggle}>
          <Text style={p.playTxt}>{playing ? '⏸' : '▶'}</Text>
        </TouchableOpacity>
        <View style={p.body}>
          <Text style={p.name} numberOfLines={1}>{name}</Text>
          <View style={p.sliderRow}>
            <Text style={p.time}>{fmtTime(pos)}</Text>
            <Slider style={p.slider} minimumValue={0} maximumValue={dur||1} value={pos}
              minimumTrackTintColor={theme.accent} maximumTrackTintColor={theme.border}
              thumbTintColor={theme.accent} onSlidingStart={()=>setSeeking(true)} onSlidingComplete={onSeekDone}/>
            <Text style={p.time}>{fmtTime(dur)}</Text>
          </View>
          {bookmarks.length>0 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={p.bmScroll}>
              {[...bookmarks].sort((a,b)=>a.ms-b.ms).map((bm,i)=>(
                <TouchableOpacity key={i} style={p.bmChip} onPress={()=>jumpTo(bm.ms)}>
                  <Text style={p.bmChipTxt}>{fmtTime(bm.ms)}{bm.label?' '+bm.label:''}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          )}
        </View>
        {onBookmark && <TouchableOpacity style={p.bmBtn} onPress={()=>onBookmark(pos)}><Text style={p.bmBtnTxt}>◈</Text></TouchableOpacity>}
      </View>
    </View>
  );
}
const pStyles = t => StyleSheet.create({
  wrap:      { backgroundColor:t.surface, borderRadius:10, padding:10, marginBottom:8, borderWidth:1, borderColor:t.border },
  row:       { flexDirection:'row', alignItems:'center', gap:10 },
  playBtn:   { width:36, height:36, borderRadius:18, backgroundColor:t.accent, justifyContent:'center', alignItems:'center' },
  playTxt:   { color:t.bg, fontSize:14, fontWeight:'700' },
  body:      { flex:1 },
  name:      { fontSize:12, color:t.text, fontWeight:'500', marginBottom:4 },
  sliderRow: { flexDirection:'row', alignItems:'center', gap:4 },
  time:      { fontSize:10, color:t.textSub, width:34 },
  slider:    { flex:1, height:28 },
  bmScroll:  { marginTop:4 },
  bmChip:    { backgroundColor:t.accentBg, borderRadius:10, paddingHorizontal:8, paddingVertical:3, marginRight:4 },
  bmChipTxt: { fontSize:10, color:t.accent, fontWeight:'500' },
  bmBtn:     { width:30, height:30, justifyContent:'center', alignItems:'center' },
  bmBtnTxt:  { fontSize:18, color:t.accent },
});

// ── Markdown renderer (basic) ───────────────────────────────────
function MdLine({ line, theme }) {
  const s = mdStyles(theme);
  if (/^### /.test(line)) return <Text style={s.h3}>{renderRichText(line.slice(4), s.h3, theme)}</Text>;
  if (/^## /.test(line))  return <Text style={s.h2}>{renderRichText(line.slice(3), s.h2, theme)}</Text>;
  if (/^# /.test(line))   return <Text style={s.h1}>{renderRichText(line.slice(2), s.h1, theme)}</Text>;
  if (/^- \[x\] /i.test(line)) return <View style={s.checkRow}><View style={[s.checkbox,s.checked]}/><Text style={[s.checkTxt,s.checkedTxt]}>{renderRichText(line.slice(6), s.checkTxt, theme)}</Text></View>;
  if (/^- \[ \] /i.test(line)) return <View style={s.checkRow}><View style={s.checkbox}/><Text style={s.checkTxt}>{renderRichText(line.slice(6), s.checkTxt, theme)}</Text></View>;
  if (/^[-*] /.test(line)) return <View style={s.bulletRow}><View style={s.bullet}/><Text style={s.bulletTxt}>{renderRichText(line.slice(2), s.bulletTxt, theme)}</Text></View>;
  if (line.trim()==='') return <View style={{height:8}}/>;
  return <Text style={s.para}>{renderRichText(line, s.para, theme)}</Text>;
}
const mdStyles = t => StyleSheet.create({
  h1:         { fontSize:22, fontWeight:'700', color:t.text, marginTop:14, marginBottom:4 },
  h2:         { fontSize:18, fontWeight:'700', color:t.text, marginTop:12, marginBottom:3 },
  h3:         { fontSize:15, fontWeight:'700', color:t.text, marginTop:10, marginBottom:2 },
  para:       { fontSize:15, color:t.text, lineHeight:24, marginBottom:4 },
  bold:       { fontWeight:'700', color:t.text },
  italic:     { fontStyle:'italic', color:t.text },
  bulletRow:  { flexDirection:'row', alignItems:'flex-start', marginBottom:4 },
  bullet:     { width:5, height:5, borderRadius:3, backgroundColor:t.accent, marginTop:9, marginRight:10 },
  bulletTxt:  { flex:1, fontSize:15, color:t.text, lineHeight:24 },
  checkRow:   { flexDirection:'row', alignItems:'flex-start', marginBottom:4 },
  checkbox:   { width:16, height:16, borderRadius:4, borderWidth:1.5, borderColor:t.accent, marginTop:4, marginRight:10 },
  checked:    { backgroundColor:t.accent },
  checkTxt:   { flex:1, fontSize:15, color:t.text, lineHeight:24 },
  checkedTxt: { textDecorationLine:'line-through', color:t.textSub },
});

// ── MAIN SCREEN ─────────────────────────────────────────────────
export default function NoteScreen({ navigation, route }) {
  const { folderId, noteId, noteName } = route.params;
  const { theme } = useTheme();
  const { notes, updateNote } = useStorage();
  const note = (notes[folderId]||[]).find(n=>n.id===noteId) || {};

  const [tab,           setTab]         = useState('Note');
  const [content,       setContent]     = useState(note.content||'');
  const [transcript,    setTranscript]  = useState(note.transcript||'');
  const [attachments,   setAtts]        = useState(note.attachments||[]);
  const [recordings,    setRecs]        = useState(note.recordings||[]);
  const [inlineBlocks,  setInlines]     = useState(note.inlineBlocks||[]);
  const [tags,          setTags]        = useState(note.tags||[]);
  const [summary,       setSummary]     = useState(note.summary||'');
  const [sources,       setSources]     = useState(note.sources||[]);
  const [outline,       setOutline]     = useState(note.outline||[]);
  const [noteSummary,   setNoteSummary] = useState(note.noteSummary||'');
  const [aiLoading,     setAiLoading]   = useState(false);
  const [transcribing,  setTranscribing]= useState(false);
  const [recording,     setRecording]   = useState(null);
  const [recMillis,     setRecMillis]   = useState(0);
  const [tagInput,      setTagInput]    = useState('');
  const [showTag,       setShowTag]     = useState(false);
  const [bmModal,       setBmModal]     = useState(null);
  const [bmLabel,       setBmLabel]     = useState('');
  const [renameModal,   setRenameModal] = useState(null);
  const [renameText,    setRenameText]  = useState('');
  const [focusMode,     setFocusMode]   = useState(false);
  const [renderMd,      setRenderMd]    = useState(false);
  const [saveState,     setSaveState]   = useState('saved'); // 'saved'|'saving'|'unsaved'
  const [undoStack,     setUndoStack]   = useState([note.content||'']);
  const [linkQuery,     setLinkQuery]   = useState('');
  const [showLinkPicker,setShowLinkPicker] = useState(false);
  const [exportModal,   setExportModal] = useState(false);

  const saveTimer   = useRef(null);
  const cursorPosRef= useRef({start:0, end:0});
  const recRef      = useRef(null);
  const recTimer    = useRef(null);
  const s           = makeStyles(theme);

  const persist = useCallback((overrides={}) => {
    setSaveState('saving');
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      updateNote(folderId, noteId, { content, transcript, attachments, recordings, inlineBlocks, tags, summary, sources, outline, noteSummary, ...overrides });
      setSaveState('saved');
    }, 500);
  }, [folderId, noteId, content, transcript, attachments, recordings, inlineBlocks, tags, summary, sources, outline]);

  // ── Undo ────────────────────────────────────────────────────
  const onContentChange = (v) => {
    setSaveState('unsaved');
    setContent(v);
    setUndoStack(prev => [...prev.slice(-30), v]);
    persist({ content: v });
  };
  const handleUndo = () => {
    if (undoStack.length < 2) return;
    const newStack = undoStack.slice(0,-1);
    const prev = newStack[newStack.length-1];
    setContent(prev); setUndoStack(newStack); persist({ content: prev });
  };

  // ── Recording ───────────────────────────────────────────────
  const startRec = async () => {
    try {
      const { status } = await Audio.requestPermissionsAsync();
      if (status !== 'granted') { Alert.alert('Microphone permission required'); return; }
      await Audio.setAudioModeAsync({ allowsRecordingIOS:true, playsInSilentModeIOS:true });
      const { recording:rec } = await Audio.Recording.createAsync(Audio.RecordingOptionsPresets.HIGH_QUALITY);
      recRef.current = rec; setRecording(rec); setRecMillis(0);
      recTimer.current = setInterval(()=>setRecMillis(m=>m+100), 100);
    } catch(e) { Alert.alert('Error', e.message); }
  };

  const stopRec = async () => {
    try {
      clearInterval(recTimer.current);
      await recRef.current.stopAndUnloadAsync();
      const uri  = recRef.current.getURI();
      const dest = FileSystem.documentDirectory + 'rec_' + Date.now() + '.m4a';
      await FileSystem.moveAsync({ from:uri, to:dest });
      const newRec = { id:Date.now().toString(), name:'Recording '+( recordings.length+1), uri:dest, mimeType:'audio/m4a', bookmarks:[], createdAt:Date.now() };
      Alert.alert('Recording saved', 'Transcribe now?', [
        { text:'Later', onPress:()=>{ const r=[...recordings,newRec]; setRecs(r); persist({recordings:r}); } },
        { text:'Transcribe', onPress:()=>{ const r=[...recordings,newRec]; setRecs(r); transcribeRec(dest,r,newRec.name); } },
      ]);
    } catch(e) { Alert.alert('Error', e.message); }
    recRef.current=null; setRecording(null);
  };

  const addBookmark = (recId, ms) => {
    setBmModal({ recId, ms }); setBmLabel('');
  };
  const confirmBookmark = () => {
    const r = recordings.map(rec => rec.id===bmModal.recId
      ? { ...rec, bookmarks:[...(rec.bookmarks||[]),{ms:bmModal.ms,label:bmLabel.trim()}] }
      : rec);
    setRecs(r); persist({ recordings:r }); setBmModal(null);
  };

  // ── Transcription (XHR for Android multipart) ───────────────
  const transcribeRec = async (uri, currentRecs, recName) => {
    setTranscribing(true); setTab('Transcript');
    try {
      const text = await new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', 'https://api.groq.com/openai/v1/audio/transcriptions');
        xhr.setRequestHeader('Authorization', 'Bearer ' + GROQ_KEY);
        xhr.onload = () => { if (xhr.status===200) resolve(xhr.responseText); else reject(new Error('Status '+xhr.status+': '+xhr.responseText)); };
        xhr.onerror = () => reject(new Error('Network error'));
        const fd = new FormData();
        fd.append('file', { uri, name:'recording.m4a', type:'audio/m4a' });
        fd.append('model', 'whisper-large-v3');
        fd.append('response_format', 'text');
        fd.append('language', 'en');
        xhr.send(fd);
      });
      // Each recording gets its own labeled section
      const label = '── ' + (recName || 'Recording') + ' ──';
      const section = label + '\n' + text;
      const updated = transcript ? transcript + '\n\n' + section : section;
      setTranscript(updated);
      persist({ transcript: updated, recordings: currentRecs || recordings });
    } catch(e) { Alert.alert('Transcription error', e.message); }
    setTranscribing(false);
  };

  const deleteRec = (id) => Alert.alert('Delete recording?', null, [
    { text:'Cancel', style:'cancel' },
    { text:'Delete', style:'destructive', onPress:()=>{ const r=recordings.filter(x=>x.id!==id); setRecs(r); persist({recordings:r}); }},
  ]);

  // ── Attachments ─────────────────────────────────────────────
  const addAttachment = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory:true, type:'*/*', multiple:true });
      if (res.canceled||!res.assets?.length) return;
      const newAtts = await Promise.all(res.assets.map(async a => {
        const dest = FileSystem.documentDirectory + 'att_' + Date.now() + '_' + a.name.replace(/[^a-zA-Z0-9._-]/g,'_');
        await FileSystem.copyAsync({ from:a.uri, to:dest });
        return { id:Date.now().toString(), name:a.name, uri:dest, mimeType:a.mimeType||'', size:a.size||0 };
      }));
      const updated = [...attachments, ...newAtts]; setAtts(updated); persist({ attachments:updated });
    } catch(e) { Alert.alert('Error', e.message); }
  };

  // ── Inline insert at cursor ──────────────────────────────────
  const insertInline = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory:true, type:'*/*' });
      if (res.canceled||!res.assets?.length) return;
      const a    = res.assets[0];
      const dest = FileSystem.documentDirectory + 'inline_' + Date.now() + '_' + a.name.replace(/[^a-zA-Z0-9._-]/g,'_');
      await FileSystem.copyAsync({ from:a.uri, to:dest });
      const blockId = Date.now().toString();
      const block = { id:blockId, name:a.name, uri:dest, mimeType:a.mimeType||'', size:a.size||0, insertAfterChar: (cursorPosRef.current?.start ?? content.length) };
      const newInlines = [...inlineBlocks, block];
      setInlines(newInlines); persist({ inlineBlocks:newInlines });
    } catch(e) { Alert.alert('Error', e.message); }
  };

  const openFile = async (f) => {
    try { if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(f.uri,{mimeType:f.mimeType||'*/*',dialogTitle:f.name}); }
    catch(e) { Alert.alert('Error', e.message); }
  };

  const deleteAtt = (id) => Alert.alert('Delete attachment?', null, [
    { text:'Cancel', style:'cancel' },
    { text:'Delete', style:'destructive', onPress:()=>{ const a=attachments.filter(x=>x.id!==id); setAtts(a); persist({attachments:a}); }},
  ]);

  const renameConfirm = () => {
    if (!renameText.trim()||!renameModal) return;
    if (renameModal.type==='att') { const a=attachments.map(x=>x.id===renameModal.id?{...x,name:renameText.trim()}:x); setAtts(a); persist({attachments:a}); }
    if (renameModal.type==='rec') { const r=recordings.map(x=>x.id===renameModal.id?{...x,name:renameText.trim()}:x); setRecs(r); persist({recordings:r}); }
    setRenameModal(null); setRenameText('');
  };

  // ── Tags ─────────────────────────────────────────────────────
  const addTag = () => { const t=tagInput.trim().replace(/^#/,''); if(!t||tags.includes(t)){setTagInput('');setShowTag(false);return;} const nt=[...tags,t]; setTags(nt); setTagInput(''); setShowTag(false); persist({tags:nt}); };
  const removeTag = (t) => { const nt=tags.filter(x=>x!==t); setTags(nt); persist({tags:nt}); };

  // ── Note linking ─────────────────────────────────────────────
  const { notes: allNotesMap, folders: allFolders, saveSource: storageSaveSource } = useStorage();
  const getAllNotesFlat = () => { const all=[]; allFolders.forEach(f=>(allNotesMap[f.id]||[]).forEach(n=>all.push({...n,folderName:f.name}))); return all; };

  const onContentChangeWithLink = (v) => {
    onContentChange(v);
    const match = v.match(/\[\[([^\]]{0,30})$/);
    if (match) { setLinkQuery(match[1]); setShowLinkPicker(true); }
    else setShowLinkPicker(false);
  };
  const insertLink = (targetNote) => {
    const before = content.replace(/\[\[[^\]]*$/, '');
    const linked = before + `[[${targetNote.name}]]`;
    onContentChange(linked); setShowLinkPicker(false);
  };
  const linkResults = getAllNotesFlat().filter(n=>n.id!==noteId&&n.name.toLowerCase().includes(linkQuery.toLowerCase())).slice(0,5);

  // ── AI ───────────────────────────────────────────────────────
  const callGroq = async (prompt) => {
    const res = await fetch(GROQ_API, { method:'POST', headers:{'Content-Type':'application/json','Authorization':'Bearer '+GROQ_KEY}, body:JSON.stringify({model:GROQ_MODEL,max_tokens:1500,messages:[{role:'user',content:prompt}]}) });
    const d = await res.json();
    if (d.error) throw new Error(d.error.message);
    return d.choices?.[0]?.message?.content||'';
  };

  const handleSummarize = async () => {
    const srcText = transcript.trim()||content.trim();
    if (!srcText) { Alert.alert('Nothing to summarize'); return; }
    setTab('Summary'); setAiLoading(true);
    const label = transcript.trim()?'transcript':'notes';
    try {
      const result = await callGroq(`Summarize the following ${label} clearly and concisely, using bullet points for key ideas:\n\n${srcText}`);
      setSummary(result); persist({ summary:result });
    } catch(e) { setSummary('Error: '+e.message); }
    setAiLoading(false);
  };

  const handleOutline = async () => {
    const srcText = transcript.trim()||content.trim();
    if (!srcText) { Alert.alert('Nothing to outline'); return; }
    setTab('Outline'); setAiLoading(true);
    try {
      const result = await callGroq(`Generate a hierarchical outline/table of contents from the following text. Format as a numbered list with sub-items indented. Be concise:\n\n${srcText}`);
      const items = result.split('\n').filter(l=>l.trim()).map((l,i)=>({id:i.toString(),text:l,collapsed:false,level:l.match(/^\s+/)?1:0}));
      setOutline(items); persist({ outline:items });
    } catch(e) { setOutline([{id:'0',text:'Error: '+e.message,collapsed:false,level:0}]); }
    setAiLoading(false);
  };

  const handleNoteSummary = async () => {
    if (!content.trim()) { Alert.alert('No notes to summarize', 'Write something in the Note tab first.'); return; }
    setTab('Note Summary'); setAiLoading(true);
    try {
      const result = await callGroq(
        `Summarize the following written notes clearly and concisely. Use bullet points for key ideas, bold the main concept of each point:\n\n${content.trim()}`
      );
      setNoteSummary(result);
      persist({ noteSummary: result });
    } catch(e) { setNoteSummary('Error: ' + e.message); }
    setAiLoading(false);
  };

  // Search for real academic URLs using web search, then format results
  const searchAcademic = async (query) => {
    const res = await fetch(GROQ_API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + GROQ_KEY },
      body: JSON.stringify({
        model: GROQ_MODEL,
        max_tokens: 2000,
        messages: [{
          role: 'user',
          content: `Find 6 real, accurate academic resources about "${query}". 

Return ONLY a JSON array with fields: title, url, description, type, institution. No markdown, no explanation, no extra text.`,
        }],
      }),
    });
    const d = await res.json();
    if (d.error) return [];
    const msg = d.choices?.[0]?.message?.content || '';
    if (!msg || msg.trim() === '') return [];
    const clean = msg.replace(/```json|```/g, '').trim();
    const match = clean.match(/\[[\s\S]*\]/);
    if (!match) return [];
    try {
      return JSON.parse(match[0]);
    } catch (_) {
      return [];
    }
  };

  const handleSources = async (override) => {
    setTab('Sources'); setAiLoading(true);
    try {
      let topic = override || '';
      if (!topic) {
        const src = transcript.trim() || content.trim() || noteName;
        topic = await callGroq(`In 5 words or less, what is the main topic of this text?\n\n${src.slice(0, 500)}`);
      }
      topic = topic.trim().replace(/^["']+|["']+$/g, '');

      const prompt = `You are an academic librarian with deep knowledge of online academic resources.

Find 6 real academic resources about: "${topic}"

Rules:
- ONLY include URLs you are certain are real and working
- Prioritize: MIT OCW, Berkeley, Stanford, arXiv, OpenStax, NPTEL, named textbooks
- For "${topic}": think of the most famous textbooks, courses, and papers in this field
- Include the most well-known authors and institutions associated with this topic
- For each: title (real full title), url (real URL — use institution homepage if unsure of exact page), description (what it covers), type (Lecture Slides / Textbook / Research Paper / Video Lecture / Reference Book), institution (e.g. "MIT OpenCourseWare", "UC Berkeley", "arXiv")
- If a famous textbook exists for this topic (like Russell & Norvig for AI), include it

Respond ONLY with a valid JSON array. No markdown, no explanation.`;

      const parsed = await searchAcademic(topic);
      if (!parsed || parsed.length === 0) {
        setSources([]);
      } else {
        setSources(parsed);
        persist({ sources: parsed });
      }
    } catch(e) { setSources([]); }
    setAiLoading(false);
  };

  const saveSource = (src) => {
    try { storageSaveSource(src); Alert.alert('Saved', 'Source saved to Library.'); }
    catch(e) { Alert.alert('Error saving', e.message); }
  };

  // ── Export ───────────────────────────────────────────────────
  const exportTxt = async () => {
    const txt = `# ${noteName}\n\n${content}${transcript?'\n\n## Transcript\n\n'+transcript:''}${summary?'\n\n## Summary\n\n'+summary:''}`;
    const path = FileSystem.cacheDirectory + noteName.replace(/[^a-zA-Z0-9]/g,'_') + '.txt';
    await FileSystem.writeAsStringAsync(path, txt);
    await Sharing.shareAsync(path, { mimeType:'text/plain', dialogTitle:'Export Note' });
    setExportModal(false);
  };

  // ── Formatted summary renderer ────────────────────────────────
  const renderSummary = (text) => {
    return text.split('\n').filter(l=>l.trim()).map((line,i)=>{
      const isBullet = /^[*\-•]/.test(line.trim());
      const clean = line.replace(/^[*\-•]\s*/,'');
      if (isBullet) {
        const parts = clean.split(':');
        return (
          <View key={i} style={s.bulletRow}>
            <View style={s.bulletDot}/>
            <Text style={s.bulletTxt}>
              {parts.length>1
                ? <>
                    <Text style={s.bulletHead}>{parts[0].trim()}</Text>
                    <Text style={s.bulletBody}>: {parts.slice(1).join(':').trim()}</Text>
                  </>
                : renderRichText(clean, s.bulletTxt, theme)
              }
            </Text>
          </View>
        );
      }
      return <Text key={i} style={s.aiPara}>{renderRichText(line, s.aiPara, theme)}</Text>;
    });
  };

  // ── Link renderer ────────────────────────────────────────────
  const renderWithLinks = (text) => {
    const segs = []; let last=0;
    const urlRe = /(https?:\/\/[^\s]+)/g; let m;
    while ((m=urlRe.exec(text))!==null) {
      if (m.index>last) segs.push({t:'text',v:text.slice(last,m.index)});
      segs.push({t:'url',v:m[0]}); last=m.index+m[0].length;
    }
    if (last<text.length) segs.push({t:'text',v:text.slice(last)});
    return segs.map((seg,i)=>seg.t==='url'
      ? <Text key={i} style={s.link} onLongPress={()=>Alert.alert('Open link?',seg.v,[{text:'Cancel',style:'cancel'},{text:'Open',onPress:()=>Linking.openURL(seg.v)}])}>{seg.v}</Text>
      : <Text key={i} style={s.editorTxt}>{seg.v}</Text>
    );
  };

  // ── Formatting toolbar actions ────────────────────────────────
  const insertFmt = (prefix, suffix='') => {
    const sel   = cursorPosRef.current || {start:content.length, end:content.length};
    const start = sel.start ?? content.length;
    const end   = sel.end ?? start;
    const selected = content.slice(start, end);
    let newC;
    if (selected && suffix) {
      // Wrap selected text with prefix/suffix
      newC = content.slice(0,start) + prefix + selected + suffix + content.slice(end);
    } else if (suffix) {
      // No selection: insert markers and place cursor between them
      newC = content.slice(0,start) + prefix + suffix + content.slice(start);
    } else {
      // Line prefix (headings, bullets): insert at line start
      const lineStart = content.lastIndexOf('\n', start-1) + 1;
      newC = content.slice(0,lineStart) + prefix + content.slice(lineStart);
    }
    onContentChange(newC);
  };

  const sv = { dot: saveState==='saved'?theme.accent:saveState==='saving'?'#c8a840':'#c04040' };

  // ── Focus mode ───────────────────────────────────────────────
  if (focusMode) return (
    <View style={[s.root,{padding:0}]}>
      <TextInput style={[s.editor,{flex:1,margin:0,borderRadius:0,borderWidth:0,paddingTop:60,paddingHorizontal:20}]}
        value={content} onChangeText={onContentChange} multiline textAlignVertical="top" autoFocus
        placeholder="Writing..." placeholderTextColor={theme.textSub}
        onSelectionChange={e=>{ cursorPosRef.current=e.nativeEvent.selection; }}/>
      <TouchableOpacity style={s.focusExit} onPress={()=>setFocusMode(false)}>
        <Text style={s.focusExitTxt}>Exit Focus</Text>
      </TouchableOpacity>
    </View>
  );

  return (
    <KeyboardAvoidingView style={s.root} behavior={Platform.OS==='ios'?'padding':undefined}>
      {/* Header */}
      <View style={s.header}>
        <TouchableOpacity style={s.back} onPress={()=>navigation.goBack()}><Text style={s.backTxt}>‹</Text></TouchableOpacity>
        <Text style={s.headerTitle} numberOfLines={1}>{noteName}</Text>
        <View style={s.headerRight}>
          <View style={[s.saveDot,{backgroundColor:sv.dot}]}/>
          <TouchableOpacity style={s.aiBtn} onPress={()=>{if(tab==='Summary')handleSummarize();else if(tab==='Sources')handleSources();else if(tab==='Outline')handleOutline();else if(tab==='Note Summary')handleNoteSummary();else handleSummarize();}}>
            <Text style={s.aiBtnTxt}>✦</Text>
          </TouchableOpacity>
          <TouchableOpacity style={s.aiBtn} onPress={()=>setExportModal(true)}><Text style={s.aiBtnTxt}>↑</Text></TouchableOpacity>
          <TouchableOpacity style={s.aiBtn} onPress={()=>setFocusMode(true)}><Text style={s.aiBtnTxt}>⊙</Text></TouchableOpacity>
        </View>
      </View>

      {/* Tabs */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.tabBar} contentContainerStyle={s.tabBarContent}>
        {TABS.map(t=>(
          <TouchableOpacity key={t} style={[s.tabBtn,tab===t&&s.tabBtnActive]} onPress={()=>setTab(t)}>
            <Text style={[s.tabTxt,tab===t&&s.tabTxtActive]}>{t}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {/* NOTE TAB */}
      <View style={[{flex:1}, tab!=='Note' && {display:'none'}]}>
          {/* Formatting toolbar */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.fmtBar} contentContainerStyle={s.fmtBarContent}>
            {[['B','**','**'],['I','*','*'],['H1','# ',''],['H2','## ',''],['H3','### ',''],['•','- ',''],['[ ]','- [ ] ','']].map(([lbl,pre,suf])=>(
              <TouchableOpacity key={lbl} style={s.fmtBtn} onPress={()=>insertFmt(pre,suf||'')}>
                <Text style={s.fmtBtnTxt}>{lbl}</Text>
              </TouchableOpacity>
            ))}
            <TouchableOpacity style={s.fmtBtn} onPress={handleUndo}><Text style={s.fmtBtnTxt}>↩</Text></TouchableOpacity>
            <TouchableOpacity style={s.fmtBtn} onPress={()=>setRenderMd(v=>!v)}><Text style={[s.fmtBtnTxt,renderMd&&{color:theme.accent}]}>Md</Text></TouchableOpacity>
            <TouchableOpacity style={s.fmtBtn} onPress={insertInline}><Text style={s.fmtBtnTxt}>Img</Text></TouchableOpacity>
            <TouchableOpacity style={s.fmtBtn} onPress={addAttachment}><Text style={s.fmtBtnTxt}>+File</Text></TouchableOpacity>
            <TouchableOpacity style={s.fmtBtn} onPress={()=>setShowTag(v=>!v)}><Text style={s.fmtBtnTxt}>#Tag</Text></TouchableOpacity>
          </ScrollView>

          <ScrollView style={s.scroll} keyboardShouldPersistTaps="handled">
            {/* Tag input */}
            {showTag && (
              <View style={s.tagInputRow}>
                <TextInput style={s.tagInput} placeholder="Add tag..." placeholderTextColor={theme.textSub} value={tagInput} onChangeText={setTagInput} onSubmitEditing={addTag} autoFocus returnKeyType="done"/>
                <TouchableOpacity style={s.tagAddBtn} onPress={addTag}><Text style={s.tagAddBtnTxt}>Add</Text></TouchableOpacity>
              </View>
            )}
            {tags.length>0 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.tagScroll}>
                {tags.map(t=>(
                  <TouchableOpacity key={t} style={s.tagChip} onLongPress={()=>removeTag(t)}>
                    <Text style={s.tagChipTxt}>#{t}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            )}

            {/* Note editor or markdown preview */}
            {renderMd
              ? <View style={s.mdPreview}>{content.split('\n').map((line,i)=><MdLine key={i} line={line} theme={theme}/>)}</View>
              : <TextInput style={s.editor} value={content} onChangeText={onContentChangeWithLink}
                  onSelectionChange={e=>{ cursorPosRef.current=e.nativeEvent.selection; }}
                  placeholder="Start writing... (type [[ to link a note)" placeholderTextColor={theme.textSub}
                  multiline textAlignVertical="top" maxLength={150000}/>
            }

            {/* Link picker */}
            {showLinkPicker && linkResults.length>0 && (
              <View style={s.linkPicker}>
                {linkResults.map(n=>(
                  <TouchableOpacity key={n.id} style={s.linkPickerRow} onPress={()=>insertLink(n)}>
                    <Text style={s.linkPickerTxt}>{n.name}</Text>
                    <Text style={s.linkPickerSub}>{n.folderName}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}

            {/* Inline blocks at cursor positions */}
            {[...inlineBlocks].sort((a,b)=>(a.insertAfterChar||0)-(b.insertAfterChar||0)).map(block=>(
              <View key={block.id} style={s.inlineBlock}>
                {isImg(block.mimeType)
                  ? <Image source={{uri:block.uri}} style={s.inlineImg} resizeMode="contain"/>
                  : isAudio(block.mimeType)||isVideo(block.mimeType)
                    ? <MediaPlayer uri={block.uri} name={block.name} theme={theme}/>
                    : <TouchableOpacity style={s.fileRow} onPress={()=>openFile(block)}>
                        <Text style={s.fileLabel}>{typeLabel(block.mimeType)}</Text>
                        <Text style={s.fileName} numberOfLines={1}>{block.name}</Text>
                        <Text style={s.fileOpen}>↗</Text>
                      </TouchableOpacity>
                }
              </View>
            ))}

            {/* Recordings */}
            {recordings.length>0 && <Text style={s.sectionLabel}>Recordings</Text>}
            {recordings.map(rec=>(
              <View key={rec.id}>
                <MediaPlayer uri={rec.uri} name={rec.name} bookmarks={rec.bookmarks||[]}
                  onBookmark={(ms)=>addBookmark(rec.id,ms)} theme={theme}/>
                <View style={s.recActions}>
                  <TouchableOpacity style={s.recAct} onPress={()=>transcribeRec(rec.uri,null,rec.name)}><Text style={s.recActTxt}>Transcribe</Text></TouchableOpacity>
                  <TouchableOpacity style={s.recAct} onPress={()=>{setRenameModal({id:rec.id,type:'rec'});setRenameText(rec.name);}}><Text style={s.recActTxt}>Rename</Text></TouchableOpacity>
                  <TouchableOpacity style={s.recAct} onPress={()=>deleteRec(rec.id)}><Text style={[s.recActTxt,{color:'#c04040'}]}>Delete</Text></TouchableOpacity>
                </View>
              </View>
            ))}

            {/* Attachments */}
            {attachments.length>0 && <Text style={s.sectionLabel}>Attachments</Text>}
            {attachments.map(att=>(
              isImg(att.mimeType)
                ? <View key={att.id} style={s.attImgWrap}>
                    <TouchableOpacity onPress={()=>openFile(att)}>
                      <Image source={{uri:att.uri}} style={s.attImg} resizeMode="contain"/>
                    </TouchableOpacity>
                    <TouchableOpacity style={s.attTrash} onPress={()=>deleteAtt(att.id)}>
                      <Text style={s.attTrashTxt}>🗑</Text>
                    </TouchableOpacity>
                  </View>
                : isAudio(att.mimeType)||isVideo(att.mimeType)
                  ? <View key={att.id} style={s.playerWrap}>
                      <MediaPlayer uri={att.uri} name={att.name} theme={theme}/>
                      <TouchableOpacity style={s.attTrashInline} onPress={()=>deleteAtt(att.id)}>
                        <Text style={s.attTrashTxt}>🗑</Text>
                      </TouchableOpacity>
                    </View>
                  : <View key={att.id} style={s.fileRowWrap}>
                      <TouchableOpacity style={s.fileRowInner} onPress={()=>openFile(att)} onLongPress={()=>Alert.alert(att.name,null,[{text:'Open',onPress:()=>openFile(att)},{text:'Rename',onPress:()=>{setRenameModal({id:att.id,type:'att'});setRenameText(att.name);}},{text:'Cancel',style:'cancel'}])}>
                        <Text style={s.fileLabel}>{typeLabel(att.mimeType)}</Text>
                        <View style={s.fileBody}><Text style={s.fileName} numberOfLines={1}>{att.name}</Text>{!!att.size&&<Text style={s.fileSize}>{fmtSize(att.size)}</Text>}</View>
                        <Text style={s.fileOpen}>↗</Text>
                      </TouchableOpacity>
                      <TouchableOpacity style={s.attTrashInline} onPress={()=>deleteAtt(att.id)}>
                        <Text style={s.attTrashTxt}>🗑</Text>
                      </TouchableOpacity>
                    </View>
            ))}

            {/* Recording button */}
            <View style={s.recRow}>
              {recording
                ? <TouchableOpacity style={[s.recBtn,s.recBtnActive]} onPress={stopRec}>
                    <View style={s.recDot}/>
                    <Text style={s.recBtnTxt}>{fmtTime(recMillis)} — Stop</Text>
                  </TouchableOpacity>
                : <TouchableOpacity style={s.recBtn} onPress={startRec}>
                    <Text style={s.recBtnTxt}>Record</Text>
                  </TouchableOpacity>
              }
            </View>
            <View style={{height:80}}/>
          </ScrollView>
        </View>

      {/* TRANSCRIPT TAB */}
      <ScrollView style={[s.scroll, tab!=='Transcript' && {display:'none'}]} keyboardShouldPersistTaps="handled">
          {transcribing && <View style={s.banner}><ActivityIndicator color={theme.accent} size="small"/><Text style={s.bannerTxt}>Transcribing with Whisper...</Text></View>}
          {recordings.filter(r=>(r.bookmarks||[]).length>0).map(r=>(
            <View key={r.id} style={s.bmSection}>
              <Text style={s.bmSectionTitle}>{r.name}</Text>
              {[...(r.bookmarks||[])].sort((a,b)=>a.ms-b.ms).map((bm,i)=>(
                <View key={i} style={s.bmRow}>
                  <View style={s.bmDot}/>
                  <Text style={s.bmTime}>{fmtTime(bm.ms)}</Text>
                  {!!bm.label&&<Text style={s.bmLabel}>{bm.label}</Text>}
                </View>
              ))}
            </View>
          ))}
          <Text style={s.hint}>Word-for-word transcription. Summary is generated from this.</Text>
          <TextInput style={s.editor} value={transcript}
            onChangeText={v=>{setTranscript(v);persist({transcript:v});}}
            placeholder="Transcript appears here after transcribing..." placeholderTextColor={theme.textSub}
            multiline textAlignVertical="top" maxLength={150000}/>
          <Text style={s.wc}>{transcript.trim()?transcript.trim().split(/\s+/).length:0} words</Text>
          <View style={{height:80}}/>
        </ScrollView>

      {/* SUMMARY TAB */}
      <ScrollView style={[s.scroll, tab!=='Summary' && {display:'none'}]}>
          {aiLoading
            ? <View style={s.aiCenter}><ActivityIndicator color={theme.accent} size="large"/><Text style={s.aiCenterTxt}>Summarizing...</Text></View>
            : summary
              ? <View style={s.aiContent}>{renderSummary(summary)}<TouchableOpacity style={s.regenBtn} onPress={handleSummarize}><Text style={s.regenTxt}>Regenerate</Text></TouchableOpacity></View>
              : <View style={s.aiCenter}><Text style={s.aiCenterTxt}>Tap ✦ to summarize.{'\n'}Based on transcript first, then notes.</Text></View>
          }
        </ScrollView>

      {/* SOURCES TAB */}
      <ScrollView style={[s.scroll, tab!=='Sources' && {display:'none'}]}>
          {aiLoading
            ? <View style={s.aiCenter}><ActivityIndicator color={theme.accent} size="large"/><Text style={s.aiCenterTxt}>Finding sources...</Text></View>
            : <>
                {sources.map((src,i)=>(
                  <View key={i} style={s.srcCard}>
                    <View style={s.srcHeader}>
                      <Text style={s.srcType}>{src.type?.toUpperCase()}</Text>
                      {!!src.institution && <Text style={s.srcInstitution}>{src.institution}</Text>}
                    </View>
                    <Text style={s.srcTitle}>{src.title}</Text>
                    <Text style={s.srcDesc}>{src.description}</Text>
                    <View style={s.srcActions}>
                      {!!src.url&&<TouchableOpacity onPress={()=>Linking.openURL(src.url)}><Text style={s.srcLink}>Open ↗</Text></TouchableOpacity>}
                      <TouchableOpacity onPress={()=>saveSource(src)}><Text style={s.srcSave}>Save</Text></TouchableOpacity>
                    </View>
                  </View>
                ))}
                <TouchableOpacity style={s.regenBtn} onPress={()=>handleSources()}><Text style={s.regenTxt}>{sources.length?'Find more':'Find sources'}</Text></TouchableOpacity>
              </>
          }
        </ScrollView>

      {/* OUTLINE TAB */}
      <ScrollView style={[s.scroll, tab!=='Outline' && {display:'none'}]}>
          {aiLoading
            ? <View style={s.aiCenter}><ActivityIndicator color={theme.accent} size="large"/><Text style={s.aiCenterTxt}>Generating outline...</Text></View>
            : outline.length>0
              ? <View style={s.aiContent}>
                  {outline.map((item,i)=>(
                    <View key={i} style={[s.outlineRow,{paddingLeft:item.level*20}]}>
                      <View style={[s.outlineDot,{backgroundColor:item.level===0?theme.accent:theme.border}]}/>
                      <Text style={[s.outlineTxt,item.level===0&&{fontWeight:'700',color:theme.text}]}>{item.text.replace(/^[\d.]+\s*/,'').replace(/^\s+/,'')}</Text>
                    </View>
                  ))}
                  <TouchableOpacity style={s.regenBtn} onPress={handleOutline}><Text style={s.regenTxt}>Regenerate</Text></TouchableOpacity>
                </View>
              : <View style={s.aiCenter}><Text style={s.aiCenterTxt}>Tap ✦ to generate an outline{'\n'}from your note or transcript.</Text></View>
          }
        </ScrollView>

      {/* NOTE SUMMARY TAB */}
      {tab==='Note Summary' && (
        <ScrollView style={s.scroll}>
          {aiLoading
            ? <View style={s.aiCenter}><ActivityIndicator color={theme.accent} size="large"/><Text style={s.aiCenterTxt}>Summarizing notes...</Text></View>
            : noteSummary
              ? <View style={s.aiContent}>
                  <View style={s.noteSumHeader}>
                    <Text style={s.noteSumLabel}>Summary of written notes</Text>
                    <Text style={s.noteSumWc}>{content.trim().split(/\s+/).filter(Boolean).length} words in note</Text>
                  </View>
                  {renderSummary(noteSummary)}
                  <TouchableOpacity style={s.regenBtn} onPress={handleNoteSummary}><Text style={s.regenTxt}>Regenerate</Text></TouchableOpacity>
                </View>
              : <View style={s.aiCenter}>
                  <Text style={s.aiCenterTxt}>{"Tap ✦ to summarize your written notes.\n\nThis tab summarizes only what you type — not the recording transcript."}</Text>
                </View>
          }
        </ScrollView>
      )}

      {/* Bookmark label modal */}
      <Modal visible={!!bmModal} transparent animationType="fade">
        <Pressable style={s.overlay} onPress={()=>setBmModal(null)}>
          <Pressable style={s.modal}>
            <Text style={s.modalTitle}>Add Bookmark at {bmModal?fmtTime(bmModal.ms):''}</Text>
            <TextInput style={s.input} placeholder="Label (optional)..." placeholderTextColor={theme.textSub} value={bmLabel} onChangeText={setBmLabel} autoFocus onSubmitEditing={confirmBookmark}/>
            <View style={s.rowBtns}>
              <TouchableOpacity style={s.btnSec} onPress={()=>setBmModal(null)}><Text style={s.btnSecT}>Cancel</Text></TouchableOpacity>
              <TouchableOpacity style={s.btnPri} onPress={confirmBookmark}><Text style={s.btnPriT}>Save</Text></TouchableOpacity>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Rename modal */}
      <Modal visible={!!renameModal} transparent animationType="fade">
        <Pressable style={s.overlay} onPress={()=>setRenameModal(null)}>
          <Pressable style={s.modal}>
            <Text style={s.modalTitle}>Rename</Text>
            <TextInput style={s.input} value={renameText} onChangeText={setRenameText} autoFocus placeholderTextColor={theme.textSub} onSubmitEditing={renameConfirm}/>
            <View style={s.rowBtns}>
              <TouchableOpacity style={s.btnSec} onPress={()=>setRenameModal(null)}><Text style={s.btnSecT}>Cancel</Text></TouchableOpacity>
              <TouchableOpacity style={s.btnPri} onPress={renameConfirm}><Text style={s.btnPriT}>Rename</Text></TouchableOpacity>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Export modal */}
      <Modal visible={exportModal} transparent animationType="fade">
        <Pressable style={s.overlay} onPress={()=>setExportModal(false)}>
          <Pressable style={s.modal}>
            <Text style={s.modalTitle}>Export Note</Text>
            <TouchableOpacity style={[s.btnPri,{marginBottom:10}]} onPress={exportTxt}><Text style={s.btnPriT}>Share as .txt</Text></TouchableOpacity>
            <TouchableOpacity style={s.btnSec} onPress={()=>setExportModal(false)}><Text style={s.btnSecT}>Cancel</Text></TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const makeStyles = t => StyleSheet.create({
  root:         { flex:1, backgroundColor:t.bg },
  header:       { flexDirection:'row', alignItems:'center', paddingHorizontal:14, paddingTop:56, paddingBottom:10, borderBottomWidth:1, borderColor:t.border },
  back:         { width:36, height:36, justifyContent:'center' },
  backTxt:      { fontSize:28, color:t.text, lineHeight:34 },
  headerTitle:  { flex:1, fontSize:16, fontWeight:'700', color:t.text, marginHorizontal:8 },
  headerRight:  { flexDirection:'row', alignItems:'center', gap:6 },
  saveDot:      { width:7, height:7, borderRadius:4 },
  aiBtn:        { width:32, height:32, borderRadius:16, backgroundColor:t.surface, justifyContent:'center', alignItems:'center' },
  aiBtnTxt:     { fontSize:14, color:t.accent, fontWeight:'700' },
  tabBar:       { maxHeight:44, borderBottomWidth:1, borderColor:t.border },
  tabBarContent:{ paddingHorizontal:12, gap:4, alignItems:'center' },
  tabBtn:       { paddingHorizontal:14, paddingVertical:10, borderRadius:20 },
  tabBtnActive: { backgroundColor:t.accent },
  tabTxt:       { fontSize:13, color:t.textSub, fontWeight:'500' },
  tabTxtActive: { color:t.bg, fontWeight:'700' },
  fmtBar:       { maxHeight:40, borderBottomWidth:1, borderColor:t.border },
  fmtBarContent:{ paddingHorizontal:8, gap:3, alignItems:'center' },
  fmtBtn:       { paddingHorizontal:10, paddingVertical:7, borderRadius:8, backgroundColor:t.surface },
  fmtBtnTxt:    { fontSize:12, color:t.text, fontWeight:'600' },
  scroll:       { flex:1 },
  editor:       { flex:1, padding:16, fontSize:15, color:t.text, lineHeight:24, minHeight:200, textAlignVertical:'top' },
  editorTxt:    { fontSize:15, color:t.text, lineHeight:24 },
  mdPreview:    { padding:16 },
  link:         { color:t.accent, textDecorationLine:'underline' },
  wc:           { fontSize:11, color:t.textSub, textAlign:'right', paddingRight:16, paddingBottom:4 },
  hint:         { fontSize:12, color:t.textSub, padding:14, paddingBottom:4 },
  sectionLabel: { fontSize:11, fontWeight:'700', color:t.textSub, letterSpacing:1, textTransform:'uppercase', paddingHorizontal:16, paddingTop:14, paddingBottom:6 },
  tagInputRow:  { flexDirection:'row', paddingHorizontal:14, paddingTop:8, gap:8 },
  tagInput:     { flex:1, backgroundColor:t.surface, borderRadius:10, padding:10, fontSize:14, color:t.text, borderWidth:1, borderColor:t.border },
  tagAddBtn:    { backgroundColor:t.accent, borderRadius:10, paddingHorizontal:14, justifyContent:'center' },
  tagAddBtnTxt: { color:t.bg, fontWeight:'700', fontSize:13 },
  tagScroll:    { paddingHorizontal:14, paddingVertical:8, maxHeight:44 },
  tagChip:      { backgroundColor:t.tag, borderRadius:12, paddingHorizontal:10, paddingVertical:5, marginRight:6 },
  tagChipTxt:   { fontSize:12, color:t.tagText, fontWeight:'500' },
  inlineBlock:  { marginHorizontal:14, marginBottom:10 },
  inlineImg:    { width:'100%', height:200, borderRadius:10 },
  attImg:       { width:'100%', height:180, borderRadius:10, marginHorizontal:14, marginBottom:8 },
  fileRow:      { flexDirection:'row', alignItems:'center', backgroundColor:t.surface, borderRadius:10, padding:12, marginHorizontal:14, marginBottom:6, borderWidth:1, borderColor:t.border },
  fileLabel:    { fontSize:10, fontWeight:'700', color:t.accent, width:36 },
  fileBody:     { flex:1 },
  fileName:     { fontSize:13, color:t.text, fontWeight:'500' },
  fileSize:     { fontSize:10, color:t.textSub, marginTop:1 },
  fileOpen:     { fontSize:16, color:t.textSub },
  recRow:       { paddingHorizontal:14, paddingTop:12 },
  recBtn:       { flexDirection:'row', alignItems:'center', justifyContent:'center', gap:8, backgroundColor:t.surface, borderRadius:12, padding:14, borderWidth:1, borderColor:t.border },
  recBtnActive: { borderColor:'#c04040' },
  recDot:       { width:8, height:8, borderRadius:4, backgroundColor:'#c04040' },
  recBtnTxt:    { fontSize:14, color:t.text, fontWeight:'600' },
  recActions:   { flexDirection:'row', gap:8, paddingHorizontal:14, paddingBottom:8 },
  recAct:       { paddingHorizontal:10, paddingVertical:5, borderRadius:8, backgroundColor:t.surface, borderWidth:1, borderColor:t.border },
  recActTxt:    { fontSize:12, color:t.textSub },
  bmSection:    { paddingHorizontal:14, paddingBottom:10 },
  bmSectionTitle:{ fontSize:12, fontWeight:'600', color:t.text, marginBottom:6 },
  bmRow:        { flexDirection:'row', alignItems:'center', gap:8, paddingVertical:3 },
  bmDot:        { width:6, height:6, borderRadius:3, backgroundColor:t.accent },
  bmTime:       { fontSize:12, color:t.accent, fontWeight:'500', width:40 },
  bmLabel:      { fontSize:12, color:t.textSub },
  banner:       { flexDirection:'row', alignItems:'center', gap:10, padding:12, backgroundColor:t.accentBg, margin:14, borderRadius:10 },
  bannerTxt:    { fontSize:13, color:t.accent },
  aiCenter:     { flex:1, alignItems:'center', justifyContent:'center', padding:40, paddingTop:80 },
  aiCenterTxt:  { fontSize:14, color:t.textSub, textAlign:'center', lineHeight:22 },
  aiContent:    { padding:16 },
  bulletRow:    { flexDirection:'row', alignItems:'flex-start', marginBottom:14 },
  bulletDot:    { width:5, height:5, borderRadius:3, backgroundColor:t.accent, marginTop:9, marginRight:12, flexShrink:0 },
  bulletTxt:    { flex:1, fontSize:15, color:t.text, lineHeight:24 },
  bulletHead:   { fontWeight:'700', color:t.text },
  bulletBody:   { color:t.textSub },
  aiPara:       { fontSize:15, color:t.text, lineHeight:24, marginBottom:10 },
  outlineRow:   { flexDirection:'row', alignItems:'flex-start', marginBottom:10 },
  outlineDot:   { width:5, height:5, borderRadius:3, marginTop:8, marginRight:10, flexShrink:0 },
  outlineTxt:   { flex:1, fontSize:14, color:t.textSub, lineHeight:22 },
  srcCard:      { backgroundColor:t.card, borderRadius:12, padding:14, marginHorizontal:14, marginBottom:8, borderWidth:1, borderColor:t.border },
  srcHeader:     { flexDirection:'row', alignItems:'center', justifyContent:'space-between', marginBottom:3 },
  srcType:      { fontSize:9, fontWeight:'700', color:t.accent, letterSpacing:1.2 },
  srcInstitution:{ fontSize:9, fontWeight:'600', color:t.textSub, backgroundColor:t.accentBg, paddingHorizontal:7, paddingVertical:2, borderRadius:6 },
  srcTitle:     { fontSize:14, fontWeight:'600', color:t.text, marginBottom:4 },
  srcDesc:      { fontSize:12, color:t.textSub, lineHeight:18 },
  srcActions:   { flexDirection:'row', justifyContent:'flex-end', gap:12, marginTop:8 },
  srcLink:      { fontSize:12, color:t.accent, fontWeight:'600' },
  srcSave:      { fontSize:12, color:t.accent, fontWeight:'600' },
  regenBtn:     { margin:14, padding:13, borderRadius:12, backgroundColor:t.surface, alignItems:'center', borderWidth:1, borderColor:t.border },
  regenTxt:     { fontSize:14, color:t.textSub, fontWeight:'600' },
  linkPicker:   { marginHorizontal:14, backgroundColor:t.card, borderRadius:10, borderWidth:1, borderColor:t.border, overflow:'hidden' },
  linkPickerRow:{ flexDirection:'row', alignItems:'center', padding:12, borderBottomWidth:1, borderColor:t.border },
  linkPickerTxt:{ flex:1, fontSize:14, color:t.text, fontWeight:'500' },
  linkPickerSub:{ fontSize:11, color:t.textSub },
  overlay:      { flex:1, backgroundColor:'rgba(0,0,0,0.55)', justifyContent:'center', alignItems:'center' },
  modal:        { backgroundColor:t.card, borderRadius:16, padding:22, width:'85%' },
  modalTitle:   { fontSize:17, fontWeight:'700', color:t.text, marginBottom:14 },
  input:        { backgroundColor:t.surface, borderRadius:10, padding:13, fontSize:15, color:t.text, borderWidth:1, borderColor:t.border, marginBottom:14 },
  rowBtns:      { flexDirection:'row', gap:10 },
  btnSec:       { flex:1, padding:13, borderRadius:10, backgroundColor:t.surface, alignItems:'center' },
  btnSecT:      { color:t.textSub, fontWeight:'600', fontSize:14 },
  btnPri:       { flex:1, padding:13, borderRadius:10, backgroundColor:t.accent, alignItems:'center' },
  btnPriT:      { color:t.bg, fontWeight:'700', fontSize:14 },
  attImgWrap:   { position:'relative', marginHorizontal:14, marginBottom:8 },
  attTrash:     { position:'absolute', top:8, right:8, backgroundColor:'rgba(0,0,0,0.5)', borderRadius:16, width:30, height:30, justifyContent:'center', alignItems:'center' },
  attTrashInline:{ width:36, height:36, justifyContent:'center', alignItems:'center', marginLeft:4 },
  attTrashTxt:  { fontSize:14 },
  playerWrap:   { flexDirection:'row', alignItems:'center', paddingRight:8, marginHorizontal:14, marginBottom:4 },
  fileRowWrap:  { flexDirection:'row', alignItems:'center', marginHorizontal:14, marginBottom:6 },
  fileRowInner: { flex:1, flexDirection:'row', alignItems:'center', backgroundColor:t.surface, borderRadius:10, padding:12, borderWidth:1, borderColor:t.border },
  noteSumHeader:{ flexDirection:'row', justifyContent:'space-between', alignItems:'center', marginBottom:14 },
  noteSumLabel: { fontSize:12, fontWeight:'700', color:t.accent, letterSpacing:0.5 },
  noteSumWc:    { fontSize:11, color:t.textSub },
  focusExit:    { position:'absolute', bottom:40, right:20, backgroundColor:t.surface, borderRadius:20, paddingHorizontal:16, paddingVertical:10, borderWidth:1, borderColor:t.border },
  focusExitTxt: { fontSize:13, color:t.textSub, fontWeight:'600' },
});

import React, { useState, useRef } from 'react';
import { View, Text, StyleSheet, TextInput, TouchableOpacity, FlatList, KeyboardAvoidingView, Platform, ActivityIndicator, StatusBar } from 'react-native';
import { useTheme } from '../hooks/useTheme';
import { useStorage } from '../hooks/useStorage';

const GROQ_KEY   = process.env.EXPO_PUBLIC_GROQ_API_KEY || '';
const GROQ_API   = 'https://api.groq.com/openai/v1/chat/completions';
const GROQ_MODEL = process.env.EXPO_PUBLIC_GROQ_MODEL || 'llama-3.3-70b-specdec';

export default function AiChatScreen({ navigation }) {
  const { theme } = useTheme();
  const { getAllNotes } = useStorage();
  const [messages, setMessages] = useState([{ role:'assistant', content:"Hi! I have access to all your notes. Ask me anything — I can summarise, find info, compare notes, or answer questions based on what you've written." }]);
  const [input, setInput]       = useState('');
  const [loading, setLoading]   = useState(false);
  const listRef = useRef(null);
  const s = makeStyles(theme);

  const buildContext = () => {
    const all = getAllNotes();
    if (!all.length) return 'The user has no notes yet.';
    return all.map(n =>
      `[Note: "${n.name}" | Folder: "${n.folderName}" | Tags: ${n.tags?.join(', ')||'none'}]\n${n.content||'(empty)'}${n.transcript?'\n[Transcript]: '+n.transcript:''}`
    ).join('\n\n---\n\n').slice(0, 12000);
  };

  const send = async () => {
    const text = input.trim();
    if (!text || loading) return;
    setInput('');
    const userMsg = { role:'user', content:text };
    const newMsgs = [...messages, userMsg];
    setMessages(newMsgs);
    setLoading(true);
    try {
      const context = buildContext();
      const systemPrompt = `You are a smart personal assistant with access to the user's notes. Here are all their notes:\n\n${context}\n\nAnswer questions about their notes accurately and helpfully. Be concise but thorough.`;
      const res = await fetch(GROQ_API, {
        method:'POST',
        headers:{'Content-Type':'application/json','Authorization':'Bearer '+GROQ_KEY},
        body: JSON.stringify({
          model: GROQ_MODEL,
          max_tokens: 1000,
          messages: [
            { role:'system', content: systemPrompt },
            ...newMsgs.slice(-10),
          ],
        }),
      });
      const d = await res.json();
      if (d.error) throw new Error(d.error.message);
      const reply = d.choices?.[0]?.message?.content || 'No response';
      setMessages(m => [...m, { role:'assistant', content:reply }]);
    } catch(e) {
      setMessages(m => [...m, { role:'assistant', content:'Error: '+e.message }]);
    }
    setLoading(false);
    setTimeout(()=>listRef.current?.scrollToEnd({animated:true}), 100);
  };

  return (
    <KeyboardAvoidingView style={s.root} behavior={Platform.OS==='ios'?'padding':undefined}>
      <StatusBar barStyle={theme.bg<'#888'?'light-content':'dark-content'}/>
      <View style={s.header}>
        <TouchableOpacity onPress={()=>navigation.goBack()} style={s.back}><Text style={s.backTxt}>‹</Text></TouchableOpacity>
        <Text style={s.title}>AI Chat</Text>
        <Text style={s.sub}>{getAllNotes().length} notes loaded</Text>
      </View>

      <FlatList ref={listRef} data={messages} keyExtractor={(_,i)=>i.toString()} style={s.list}
        contentContainerStyle={s.listContent}
        onContentSizeChange={()=>listRef.current?.scrollToEnd({animated:true})}
        renderItem={({item})=>(
          <View style={[s.bubble, item.role==='user'?s.userBubble:s.aiBubble]}>
            <Text style={[s.bubbleTxt, item.role==='user'?s.userTxt:s.aiTxt]}>{item.content}</Text>
          </View>
        )}
      />

      {loading && (
        <View style={s.typingRow}>
          <ActivityIndicator size="small" color={theme.accent}/>
          <Text style={s.typingTxt}>Thinking...</Text>
        </View>
      )}

      <View style={s.inputRow}>
        <TextInput style={s.textInput} placeholder="Ask about your notes..." placeholderTextColor={theme.textSub}
          value={input} onChangeText={setInput} multiline returnKeyType="send" onSubmitEditing={send}/>
        <TouchableOpacity style={[s.sendBtn,(!input.trim()||loading)&&s.sendBtnDim]} onPress={send} disabled={!input.trim()||loading}>
          <Text style={s.sendTxt}>↑</Text>
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

const makeStyles = t => StyleSheet.create({
  root:       { flex:1, backgroundColor:t.bg },
  header:     { paddingHorizontal:16, paddingTop:56, paddingBottom:12, borderBottomWidth:1, borderColor:t.border, flexDirection:'row', alignItems:'center', gap:12 },
  back:       { width:36, height:36, justifyContent:'center' },
  backTxt:    { fontSize:28, color:t.text, lineHeight:34 },
  title:      { fontSize:17, fontWeight:'700', color:t.text, flex:1 },
  sub:        { fontSize:11, color:t.textSub },
  list:       { flex:1 },
  listContent:{ padding:16, paddingBottom:8 },
  bubble:     { maxWidth:'82%', marginBottom:10, padding:13, borderRadius:16 },
  userBubble: { alignSelf:'flex-end', backgroundColor:t.accent, borderBottomRightRadius:4 },
  aiBubble:   { alignSelf:'flex-start', backgroundColor:t.card, borderWidth:1, borderColor:t.border, borderBottomLeftRadius:4 },
  bubbleTxt:  { fontSize:14, lineHeight:21 },
  userTxt:    { color:t.bg },
  aiTxt:      { color:t.text },
  typingRow:  { flexDirection:'row', alignItems:'center', gap:8, paddingHorizontal:20, paddingVertical:6 },
  typingTxt:  { fontSize:12, color:t.textSub },
  inputRow:   { flexDirection:'row', alignItems:'flex-end', padding:12, paddingBottom:Platform.OS==='ios'?28:12, gap:8, borderTopWidth:1, borderColor:t.border },
  textInput:  { flex:1, backgroundColor:t.surface, borderRadius:14, paddingHorizontal:14, paddingVertical:10, fontSize:15, color:t.text, maxHeight:120, borderWidth:1, borderColor:t.border },
  sendBtn:    { width:40, height:40, borderRadius:20, backgroundColor:t.accent, justifyContent:'center', alignItems:'center' },
  sendBtnDim: { opacity:0.4 },
  sendTxt:    { fontSize:18, color:t.bg, fontWeight:'700' },
});

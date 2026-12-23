import React, { useState, useMemo } from 'react';
import { View, Text, StyleSheet, TextInput, TouchableOpacity, FlatList, StatusBar } from 'react-native';
import { useTheme } from '../hooks/useTheme';
import { useStorage } from '../hooks/useStorage';

export default function SearchScreen({ navigation }) {
  const { theme } = useTheme();
  const { getAllNotes } = useStorage();
  const [query, setQuery] = useState('');
  const s = makeStyles(theme);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return getAllNotes().filter(n =>
      n.name.toLowerCase().includes(q) ||
      n.content.toLowerCase().includes(q) ||
      n.transcript.toLowerCase().includes(q) ||
      (n.tags||[]).some(t=>t.toLowerCase().includes(q))
    ).map(n => {
      const idx = n.content.toLowerCase().indexOf(q);
      const snippet = idx>=0 ? '...' + n.content.slice(Math.max(0,idx-30), idx+80) + '...' : n.content.slice(0,100);
      return { ...n, snippet };
    });
  }, [query]);

  const highlight = (text, q) => {
    if (!q) return <Text style={s.snippet}>{text}</Text>;
    const parts = text.split(new RegExp(`(${q})`, 'gi'));
    return (
      <Text style={s.snippet}>
        {parts.map((p,i) => p.toLowerCase()===q.toLowerCase()
          ? <Text key={i} style={s.highlight}>{p}</Text>
          : p)}
      </Text>
    );
  };

  return (
    <View style={s.root}>
      <StatusBar barStyle={theme.bg<'#888'?'light-content':'dark-content'}/>
      <View style={s.header}>
        <TouchableOpacity onPress={()=>navigation.goBack()} style={s.back}><Text style={s.backTxt}>‹</Text></TouchableOpacity>
        <TextInput
          style={s.searchInput} placeholder="Search notes..." placeholderTextColor={theme.textSub}
          value={query} onChangeText={setQuery} autoFocus returnKeyType="search"
        />
        {query.length>0 && <TouchableOpacity onPress={()=>setQuery('')} style={s.clear}><Text style={s.clearTxt}>×</Text></TouchableOpacity>}
      </View>

      <FlatList
        data={results} keyExtractor={n=>n.id}
        contentContainerStyle={s.list}
        ListEmptyComponent={
          <View style={s.empty}>
            <Text style={s.emptyTxt}>{query ? 'No results found' : 'Search across all your notes'}</Text>
          </View>
        }
        renderItem={({item})=>(
          <TouchableOpacity style={s.card}
            onPress={()=>navigation.navigate('Note',{folderId:item.folderId,noteId:item.id,noteName:item.name})}>
            <View style={s.cardTop}>
              <Text style={s.cardTitle} numberOfLines={1}>{item.name}</Text>
              <Text style={s.cardFolder}>{item.folderName}</Text>
            </View>
            {highlight(item.snippet, query.trim())}
            {item.tags?.length>0 && (
              <View style={s.tags}>
                {item.tags.map(t=><Text key={t} style={s.tag}>#{t}</Text>)}
              </View>
            )}
          </TouchableOpacity>
        )}
      />
      {results.length>0&&<Text style={s.count}>{results.length} result{results.length!==1?'s':''}</Text>}
    </View>
  );
}

const makeStyles = t => StyleSheet.create({
  root:        { flex:1, backgroundColor:t.bg },
  header:      { flexDirection:'row', alignItems:'center', paddingHorizontal:12, paddingTop:56, paddingBottom:12, gap:8, borderBottomWidth:1, borderColor:t.border },
  back:        { width:36, height:36, justifyContent:'center', alignItems:'center' },
  backTxt:     { fontSize:28, color:t.text, lineHeight:34 },
  searchInput: { flex:1, backgroundColor:t.surface, borderRadius:12, paddingHorizontal:14, paddingVertical:11, fontSize:16, color:t.text, borderWidth:1, borderColor:t.border },
  clear:       { width:36, height:36, justifyContent:'center', alignItems:'center' },
  clearTxt:    { fontSize:22, color:t.textSub },
  list:        { padding:16, paddingBottom:60 },
  card:        { backgroundColor:t.card, borderRadius:12, padding:14, marginBottom:8, borderWidth:1, borderColor:t.border },
  cardTop:     { flexDirection:'row', alignItems:'center', marginBottom:5 },
  cardTitle:   { flex:1, fontSize:15, fontWeight:'600', color:t.text },
  cardFolder:  { fontSize:11, color:t.accent, fontWeight:'500', marginLeft:8 },
  snippet:     { fontSize:13, color:t.textSub, lineHeight:19 },
  highlight:   { backgroundColor:t.accentBg, color:t.accent, fontWeight:'600' },
  tags:        { flexDirection:'row', gap:6, marginTop:8, flexWrap:'wrap' },
  tag:         { fontSize:11, color:t.tagText, backgroundColor:t.tag, paddingHorizontal:8, paddingVertical:3, borderRadius:8 },
  empty:       { alignItems:'center', paddingTop:80 },
  emptyTxt:    { fontSize:15, color:t.textSub },
  count:       { textAlign:'center', padding:12, fontSize:12, color:t.textSub },
});

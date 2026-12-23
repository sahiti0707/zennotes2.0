import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, FlatList, TextInput, Modal, Alert, Pressable } from 'react-native';
import { useTheme } from '../hooks/useTheme';
import { useStorage } from '../hooks/useStorage';

export default function FolderScreen({ navigation, route }) {
  const { folderId, folderName } = route.params;
  const { theme } = useTheme();
  const { notes, addNote, renameNote, deleteNote, togglePinNote } = useStorage();
  const [showNew, setShowNew]   = useState(false);
  const [newName, setNewName]   = useState('');
  const [renaming, setRenaming] = useState(null);
  const [renameText, setRenameText] = useState('');
  const s = makeStyles(theme);

  const folderNotes = (notes[folderId] || []);
  const sorted = [...folderNotes].sort((a,b)=>(b.pinned?1:0)-(a.pinned?1:0));

  const handleAdd = () => { if (!newName.trim()) return; const n = addNote(folderId, newName.trim()); setNewName(''); setShowNew(false); navigation.navigate('Note',{folderId,noteId:n.id,noteName:n.name}); };
  const handleLP  = (n) => Alert.alert(n.name, null, [
    { text: n.pinned?'Unpin':'Pin', onPress:()=>togglePinNote(folderId,n.id) },
    { text:'Rename', onPress:()=>{setRenaming(n);setRenameText(n.name);} },
    { text:'Delete', style:'destructive', onPress:()=>deleteNote(folderId,n.id) },
    { text:'Cancel', style:'cancel' },
  ]);
  const handleRename = () => { if(!renameText.trim()) return; renameNote(folderId,renaming.id,renameText.trim()); setRenaming(null); };
  const fmt = (ts) => { const d=new Date(ts); return d.toLocaleDateString(undefined,{month:'short',day:'numeric'}); };

  return (
    <View style={s.root}>
      <View style={s.header}>
        <TouchableOpacity onPress={()=>navigation.goBack()} style={s.back}><Text style={s.backTxt}>‹</Text></TouchableOpacity>
        <Text style={s.title} numberOfLines={1}>{folderName}</Text>
        <View style={{width:36}}/>
      </View>
      <FlatList data={sorted} keyExtractor={n=>n.id} contentContainerStyle={s.list}
        ListEmptyComponent={<View style={s.empty}><Text style={s.emptyTxt}>No notes yet</Text></View>}
        renderItem={({item})=>(
          <TouchableOpacity style={[s.card,item.pinned&&s.cardPinned]}
            onPress={()=>navigation.navigate('Note',{folderId,noteId:item.id,noteName:item.name})}
            onLongPress={()=>handleLP(item)} activeOpacity={0.7}>
            {item.pinned&&<View style={s.pinDot}/>}
            <View style={s.cardBody}>
              <Text style={s.cardTitle}>{item.name}</Text>
              <Text style={s.cardSub} numberOfLines={1}>{item.content?.trim()||'No content'}</Text>
            </View>
            <Text style={s.cardDate}>{fmt(item.updatedAt)}</Text>
          </TouchableOpacity>
        )}
      />
      <TouchableOpacity style={s.fab} onPress={()=>setShowNew(true)}><Text style={s.fabTxt}>+</Text></TouchableOpacity>

      <Modal visible={showNew} transparent animationType="fade">
        <Pressable style={s.overlay} onPress={()=>setShowNew(false)}>
          <Pressable style={s.modal}>
            <Text style={s.modalTitle}>New Note</Text>
            <TextInput style={s.input} placeholder="Note title..." placeholderTextColor={theme.textSub} value={newName} onChangeText={setNewName} autoFocus onSubmitEditing={handleAdd}/>
            <View style={s.row}>
              <TouchableOpacity style={s.btnSec} onPress={()=>setShowNew(false)}><Text style={s.btnSecT}>Cancel</Text></TouchableOpacity>
              <TouchableOpacity style={s.btnPri} onPress={handleAdd}><Text style={s.btnPriT}>Create</Text></TouchableOpacity>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
      <Modal visible={!!renaming} transparent animationType="fade">
        <Pressable style={s.overlay} onPress={()=>setRenaming(null)}>
          <Pressable style={s.modal}>
            <Text style={s.modalTitle}>Rename Note</Text>
            <TextInput style={s.input} value={renameText} onChangeText={setRenameText} autoFocus placeholderTextColor={theme.textSub} onSubmitEditing={handleRename}/>
            <View style={s.row}>
              <TouchableOpacity style={s.btnSec} onPress={()=>setRenaming(null)}><Text style={s.btnSecT}>Cancel</Text></TouchableOpacity>
              <TouchableOpacity style={s.btnPri} onPress={handleRename}><Text style={s.btnPriT}>Rename</Text></TouchableOpacity>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const makeStyles = t => StyleSheet.create({
  root:       { flex:1, backgroundColor:t.bg },
  header:     { flexDirection:'row', alignItems:'center', paddingHorizontal:16, paddingTop:56, paddingBottom:14, borderBottomWidth:1, borderColor:t.border },
  back:       { width:36, height:36, justifyContent:'center' },
  backTxt:    { fontSize:28, color:t.text, lineHeight:34 },
  title:      { flex:1, fontSize:17, fontWeight:'700', color:t.text, textAlign:'center' },
  list:       { padding:16, paddingBottom:100 },
  card:       { backgroundColor:t.card, borderRadius:12, padding:16, marginBottom:8, borderWidth:1, borderColor:t.border, flexDirection:'row', alignItems:'center' },
  cardPinned: { borderColor:t.accent },
  pinDot:     { position:'absolute', top:10, right:10, width:6, height:6, borderRadius:3, backgroundColor:t.accent },
  cardBody:   { flex:1 },
  cardTitle:  { fontSize:15, fontWeight:'600', color:t.text },
  cardSub:    { fontSize:12, color:t.textSub, marginTop:3 },
  cardDate:   { fontSize:11, color:t.textSub, marginLeft:8 },
  empty:      { alignItems:'center', paddingTop:80 },
  emptyTxt:   { fontSize:15, color:t.textSub },
  fab:        { position:'absolute', bottom:32, right:24, width:52, height:52, borderRadius:26, backgroundColor:t.accent, justifyContent:'center', alignItems:'center', elevation:4 },
  fabTxt:     { fontSize:26, color:t.bg, fontWeight:'300', lineHeight:30 },
  overlay:    { flex:1, backgroundColor:'rgba(0,0,0,0.55)', justifyContent:'center', alignItems:'center' },
  modal:      { backgroundColor:t.card, borderRadius:16, padding:22, width:'85%' },
  modalTitle: { fontSize:17, fontWeight:'700', color:t.text, marginBottom:14 },
  input:      { backgroundColor:t.surface, borderRadius:10, padding:13, fontSize:15, color:t.text, borderWidth:1, borderColor:t.border, marginBottom:14 },
  row:        { flexDirection:'row', gap:10 },
  btnSec:     { flex:1, padding:13, borderRadius:10, backgroundColor:t.surface, alignItems:'center' },
  btnSecT:    { color:t.textSub, fontWeight:'600', fontSize:14 },
  btnPri:     { flex:1, padding:13, borderRadius:10, backgroundColor:t.accent, alignItems:'center' },
  btnPriT:    { color:t.bg, fontWeight:'700', fontSize:14 },
});

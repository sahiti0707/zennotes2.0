import React, { useState, useMemo } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView,
  Linking, Alert, StatusBar,
} from 'react-native';
import { useTheme } from '../hooks/useTheme';
import { useStorage } from '../hooks/useStorage';
import * as Sharing from 'expo-sharing';

const TYPE_ORDER = ['Image', 'Audio', 'Video', 'PDF', 'Doc', 'Sheet', 'File'];

function mimeLabel(m) {
  if (!m) return 'File';
  if (m.startsWith('image/')) return 'Image';
  if (m.startsWith('audio/') || /mp3|m4a|wav|aac|ogg/.test(m)) return 'Audio';
  if (m.startsWith('video/') || /mp4|mov|mkv|avi/.test(m)) return 'Video';
  if (m.includes('pdf')) return 'PDF';
  if (m.includes('word') || m.includes('document')) return 'Doc';
  if (m.includes('sheet') || m.includes('excel') || m.includes('csv')) return 'Sheet';
  return 'File';
}
function fmtSize(b) {
  if (!b) return '';
  if (b < 1024) return b + 'B';
  if (b < 1048576) return (b / 1024).toFixed(1) + 'KB';
  return (b / 1048576).toFixed(1) + 'MB';
}

const TABS = ['Files', 'Folders', 'Sources'];

export default function LibraryScreen({ navigation }) {
  const { theme } = useTheme();
  const { folders, notes, savedSources, deleteSavedSource } = useStorage();
  const [activeTab, setActiveTab]       = useState('Files');
  const [activeFolder, setActiveFolder] = useState(null);
  const s = styles(theme);

  // All files across all notes
  const allFiles = useMemo(() => {
    const files = [];
    folders.forEach(folder => {
      (notes[folder.id] || []).forEach(note => {
        const push = (f, src) => files.push({ ...f, folderName: folder.name, folderId: folder.id, noteName: note.name, noteId: note.id, _src: src });
        (note.attachments  || []).forEach(f => push(f, 'attachment'));
        (note.recordings   || []).forEach(f => push({ ...f, mimeType: f.mimeType || 'audio/m4a' }, 'recording'));
        (note.inlineBlocks || []).forEach(f => push(f, 'inline'));
      });
    });
    return files;
  }, [folders, notes]);

  const byType = useMemo(() => {
    const map = {};
    allFiles.forEach(f => {
      const lbl = mimeLabel(f.mimeType);
      if (!map[lbl]) map[lbl] = [];
      map[lbl].push(f);
    });
    return map;
  }, [allFiles]);

  const byFolder = useMemo(() => {
    const map = {};
    folders.forEach(fl => { map[fl.id] = { name: fl.name, files: [] }; });
    allFiles.forEach(f => { if (map[f.folderId]) map[f.folderId].files.push(f); });
    return map;
  }, [allFiles, folders]);

  const openFile = async (f) => {
    try {
      if (await Sharing.isAvailableAsync())
        await Sharing.shareAsync(f.uri, { mimeType: f.mimeType || '*/*', dialogTitle: f.name });
    } catch (e) { Alert.alert('Error', e.message); }
  };

  const renderFileRow = (f, idx) => (
    <TouchableOpacity key={f.id + idx} style={s.fileRow} onPress={() => openFile(f)}>
      <View style={s.typeTag}>
        <Text style={s.typeTagTxt}>{mimeLabel(f.mimeType)}</Text>
      </View>
      <View style={s.fileBody}>
        <Text style={s.fileName} numberOfLines={1}>{f.name}</Text>
        <Text style={s.fileMeta}>{f.folderName}  ·  {f.noteName}{f.size ? '  ·  ' + fmtSize(f.size) : ''}</Text>
      </View>
      <Text style={s.fileOpen}>↗</Text>
    </TouchableOpacity>
  );

  const currentFolderId = activeFolder || folders[0]?.id;

  return (
    <View style={s.root}>
      <StatusBar barStyle={theme.bg < '#888' ? 'light-content' : 'dark-content'} />

      <View style={s.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={s.backBtn}>
          <Text style={s.backTxt}>‹</Text>
        </TouchableOpacity>
        <Text style={s.title}>Library</Text>
        <View style={{ width: 40 }} />
      </View>

      {/* Top tabs */}
      <View style={s.tabBar}>
        {TABS.map(t => (
          <TouchableOpacity key={t} style={[s.tab, activeTab === t && s.tabActive]} onPress={() => setActiveTab(t)}>
            <Text style={[s.tabTxt, activeTab === t && s.tabTxtA]}>{t}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* FILES */}
      {activeTab === 'Files' && (
        <ScrollView style={s.scroll}>
          {allFiles.length === 0 && (
            <Text style={s.emptyTxt}>No files yet. Attach files to your notes and they will appear here.</Text>
          )}
          {TYPE_ORDER.filter(t => byType[t]?.length > 0).map(type => (
            <View key={type} style={s.group}>
              <View style={s.groupHeader}>
                <Text style={s.groupTitle}>{type}</Text>
                <Text style={s.groupCount}>{byType[type].length}</Text>
              </View>
              {byType[type].map((f, i) => renderFileRow(f, i))}
            </View>
          ))}
          <View style={{ height: 40 }} />
        </ScrollView>
      )}

      {/* FOLDERS */}
      {activeTab === 'Folders' && (
        <View style={{ flex: 1 }}>
          {/* Folder tabs scrollable */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.folderTabBar} contentContainerStyle={{ paddingHorizontal: 16 }}>
            {folders.map(f => (
              <TouchableOpacity
                key={f.id}
                style={[s.folderTab, currentFolderId === f.id && s.folderTabActive]}
                onPress={() => setActiveFolder(f.id)}
              >
                <Text style={[s.folderTabTxt, currentFolderId === f.id && s.folderTabTxtA]}>
                  {f.name}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
          <ScrollView style={s.scroll}>
            {folders.length === 0
              ? <Text style={s.emptyTxt}>No folders yet.</Text>
              : (byFolder[currentFolderId]?.files || []).length === 0
                ? <Text style={s.emptyTxt}>No files in this folder.</Text>
                : (byFolder[currentFolderId]?.files || []).map((f, i) => renderFileRow(f, i))
            }
            <View style={{ height: 40 }} />
          </ScrollView>
        </View>
      )}

      {/* SOURCES */}
      {activeTab === 'Sources' && (
        <ScrollView style={s.scroll}>
          {savedSources.length === 0 && (
            <Text style={s.emptyTxt}>
              No saved sources yet.{'\n'}Tap "Save" on any source in a note to save it here.
            </Text>
          )}
          {savedSources.map(src => (
            <View key={src.id} style={s.srcCard}>
              <View style={s.srcHeader}>
                <Text style={s.srcType}>{(src.type || 'Resource').toUpperCase()}</Text>
                <View style={s.srcActions}>
                  {!!src.url && (
                    <TouchableOpacity onPress={() => Linking.openURL(src.url)}>
                      <Text style={s.srcLink}>↗</Text>
                    </TouchableOpacity>
                  )}
                  <TouchableOpacity onPress={() =>
                    Alert.alert('Remove source?', src.title, [
                      { text: 'Cancel', style: 'cancel' },
                      { text: 'Remove', style: 'destructive', onPress: () => deleteSavedSource(src.id) },
                    ])
                  }>
                    <Text style={s.srcRemove}>Remove</Text>
                  </TouchableOpacity>
                </View>
              </View>
              <Text style={s.srcTitle}>{src.title}</Text>
              <Text style={s.srcDesc}>{src.description}</Text>
              {!!src.url && <Text style={s.srcUrl} numberOfLines={1}>{src.url}</Text>}
            </View>
          ))}
          <View style={{ height: 40 }} />
        </ScrollView>
      )}
    </View>
  );
}

const styles = (t) => StyleSheet.create({
  root:          { flex: 1, backgroundColor: t.bg },
  header:        { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 60, paddingBottom: 16 },
  backBtn:       { width: 40, height: 40, justifyContent: 'center', alignItems: 'center' },
  backTxt:       { fontSize: 30, color: t.text, lineHeight: 34 },
  title:         { flex: 1, fontSize: 20, fontWeight: '700', color: t.text, textAlign: 'center' },
  tabBar:        { flexDirection: 'row', paddingHorizontal: 16, paddingBottom: 12, gap: 8 },
  tab:           { paddingHorizontal: 16, paddingVertical: 7, borderRadius: 18, backgroundColor: t.surface },
  tabActive:     { backgroundColor: t.accent },
  tabTxt:        { fontSize: 13, color: t.textSub, fontWeight: '500' },
  tabTxtA:       { color: t.bg, fontWeight: '700' },
  scroll:        { flex: 1, paddingHorizontal: 16 },
  emptyTxt:      { fontSize: 14, color: t.textSub, textAlign: 'center', marginTop: 60, lineHeight: 22, paddingHorizontal: 20 },
  group:         { marginBottom: 20 },
  groupHeader:   { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  groupTitle:    { flex: 1, fontSize: 10, fontWeight: '700', color: t.textSub, letterSpacing: 1.3, textTransform: 'uppercase' },
  groupCount:    { fontSize: 11, color: t.textSub, backgroundColor: t.surface, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10 },
  fileRow:       { flexDirection: 'row', alignItems: 'center', backgroundColor: t.card, borderRadius: 10, padding: 12, marginBottom: 6, borderWidth: 1, borderColor: t.border },
  typeTag:       { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, backgroundColor: t.accentBg, marginRight: 10 },
  typeTagTxt:    { fontSize: 10, fontWeight: '700', color: t.accent, letterSpacing: 0.4 },
  fileBody:      { flex: 1 },
  fileName:      { fontSize: 14, color: t.text, fontWeight: '500' },
  fileMeta:      { fontSize: 11, color: t.textSub, marginTop: 2 },
  fileOpen:      { fontSize: 16, color: t.accent, marginLeft: 6 },
  folderTabBar:  { maxHeight: 46, marginBottom: 10 },
  folderTab:     { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 16, backgroundColor: t.surface, marginRight: 8 },
  folderTabActive: { backgroundColor: t.accent },
  folderTabTxt:  { fontSize: 13, color: t.textSub, fontWeight: '500' },
  folderTabTxtA: { color: t.bg, fontWeight: '700' },
  srcCard:       { backgroundColor: t.surface, borderRadius: 12, padding: 14, marginBottom: 8, borderWidth: 1, borderColor: t.border },
  srcHeader:     { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 5 },
  srcType:       { fontSize: 10, fontWeight: '700', color: t.accent, letterSpacing: 1 },
  srcActions:    { flexDirection: 'row', gap: 12, alignItems: 'center' },
  srcLink:       { fontSize: 15, color: t.accent },
  srcRemove:     { fontSize: 12, color: t.textSub },
  srcTitle:      { fontSize: 15, fontWeight: '600', color: t.text, marginBottom: 3 },
  srcDesc:       { fontSize: 13, color: t.textSub, lineHeight: 19 },
  srcUrl:        { fontSize: 11, color: t.accent, marginTop: 5 },
});

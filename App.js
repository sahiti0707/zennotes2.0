import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TextInput, TouchableOpacity, Modal, Pressable } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { ThemeProvider, useTheme } from './src/hooks/useTheme';
import { StorageProvider, useStorage } from './src/hooks/useStorage';
import HomeScreen from './src/screens/HomeScreen';
import FolderScreen from './src/screens/FolderScreen';
import NoteScreen from './src/screens/NoteScreen';
import LibraryScreen from './src/screens/LibraryScreen';
import SearchScreen from './src/screens/SearchScreen';
import AiChatScreen from './src/screens/AiChatScreen';
import GraphScreen from './src/screens/GraphScreen';

const Stack = createNativeStackNavigator();

function PinGate({ children }) {
  const { pin } = useStorage();
  const { theme } = useTheme();
  const [unlocked, setUnlocked] = useState(false);
  const [input, setInput] = useState('');
  const [error, setError] = useState(false);

  if (!pin || unlocked) return children;

  const tryPin = () => {
    if (input === pin) { setUnlocked(true); setError(false); }
    else { setError(true); setInput(''); }
  };

  return (
    <View style={{ flex:1, backgroundColor: theme.bg, justifyContent:'center', alignItems:'center', padding:32 }}>
      <Text style={{ fontSize:28, fontWeight:'700', color:theme.text, marginBottom:8 }}>Zen Notes</Text>
      <Text style={{ fontSize:14, color:theme.textSub, marginBottom:32 }}>Enter PIN to unlock</Text>
      <TextInput
        style={{ backgroundColor:theme.surface, borderRadius:12, padding:16, fontSize:24, color:theme.text, letterSpacing:8, textAlign:'center', width:180, borderWidth:1, borderColor:error?'#c03030':theme.border, marginBottom:16 }}
        value={input} onChangeText={setInput} keyboardType="number-pad" secureTextEntry maxLength={6}
        autoFocus onSubmitEditing={tryPin}
      />
      {error && <Text style={{ color:'#c03030', fontSize:13, marginBottom:12 }}>Incorrect PIN</Text>}
      <TouchableOpacity style={{ backgroundColor:theme.accent, borderRadius:12, paddingHorizontal:32, paddingVertical:13 }} onPress={tryPin}>
        <Text style={{ color:theme.bg, fontWeight:'700', fontSize:15 }}>Unlock</Text>
      </TouchableOpacity>
    </View>
  );
}

function AppNavigator() {
  return (
    <PinGate>
      <NavigationContainer>
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          <Stack.Screen name="Home"     component={HomeScreen} />
          <Stack.Screen name="Folder"   component={FolderScreen} />
          <Stack.Screen name="Note"     component={NoteScreen} />
          <Stack.Screen name="Library"  component={LibraryScreen} />
          <Stack.Screen name="Search"   component={SearchScreen} />
          <Stack.Screen name="AiChat"   component={AiChatScreen} />
          <Stack.Screen name="Graph"    component={GraphScreen} />
        </Stack.Navigator>
      </NavigationContainer>
    </PinGate>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <StorageProvider>
        <AppNavigator />
      </StorageProvider>
    </ThemeProvider>
  );
}


import React, { useEffect } from 'react';
import {
  View,
  StyleSheet,
  Dimensions,
  TouchableOpacity,
  Text,
} from 'react-native';

import Video from 'react-native-video';
import Config from 'react-native-config';

const { width } = Dimensions.get('window');

// Select video according to running app flavor
const getIntroVideo = () => {
  const appName = (Config.APP_NAME || '').replace(/\s+/g, '').toLowerCase();
  const variant = (Config.APP_VARIANT || '').trim().toLowerCase();

  console.log('APP_NAME:', Config.APP_NAME, '| APP_VARIANT:', Config.APP_VARIANT);

  if (appName.includes('lpsharma') || variant.includes('lpsharma')) {
    console.log('SELECTED VIDEO: LP SHARMA');
    return require('../../android/app/src/lpsharma/assets/intro.mp4');
  }

  if (variant === 'sanjay') {
    console.log('SELECTED VIDEO: SANJAY');
    return require('../../android/app/src/sanjay/assets/intro.mp4');
  }

  if (variant === 'radhamohan') {
    console.log('SELECTED VIDEO: RADHA MOHAN');
    return require('../../android/app/src/radhamohan/assets/intro.mp4');
  }

  console.log('VIDEO CONFIGURATION NOT FOUND');
  return null;
};

const YouTubeSplash = ({ onComplete }) => {
  const videoSource = getIntroVideo();

  useEffect(() => {
    const timer = setTimeout(() => {
      onComplete?.();
    }, 10000);

    return () => clearTimeout(timer);
  }, [onComplete]);

  return (
    <View style={styles.container}>

      {videoSource && (
        <Video
          source={videoSource}
          style={styles.video}
          resizeMode="contain"
          repeat={true}
          muted={false}
          paused={false}
          controls={false}
          onLoad={() => {
            console.log('INTRO VIDEO LOADED SUCCESSFULLY');
          }}
          onError={(error) => {
            console.log('INTRO VIDEO ERROR:', error);
          }}
          onBuffer={(data) => {
            console.log('INTRO VIDEO BUFFERING:', data);
          }}
        />
      )}

      <TouchableOpacity
        style={styles.skipButton}
        onPress={onComplete}
      >
        <Text style={styles.skipText}>Skip</Text>
      </TouchableOpacity>

    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000',
    justifyContent: 'center',
    alignItems: 'center',
  },

  video: {
    width: width * 0.85,
    height: 250,
    alignSelf: 'center',
  },

  skipButton: {
    position: 'absolute',
    bottom: 40,
    alignSelf: 'center',
    backgroundColor: '#fff',
    paddingVertical: 10,
    paddingHorizontal: 22,
    borderRadius: 25,
    elevation: 5,
  },

  skipText: {
    color: '#000',
    fontSize: 16,
    fontWeight: 'bold',
  },
});

export default YouTubeSplash;

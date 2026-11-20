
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
  switch (Config.APP_VARIANT) {

    case 'sanjay':
      return require('../../android/app/src/sanjay/assets/intro.mp4');

    case 'radhamohan':
      return require('../../android/app/src/radhamohan/assets/intro.mp4');

    default:
      return require('../../android/app/src/sanjay/assets/intro.mp4');
  }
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

      <Video
        source={videoSource}
        style={styles.video}
        resizeMode="cover"
        repeat={true}
        muted={false}
        paused={false}
        onError={(error) => console.log('Video Error:', error)}
      />

      {/* Skip Button */}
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
    width: width,
    height: 300,
  },

  skipButton: {
    position: 'absolute',
    bottom: 40,
    backgroundColor: '#fff',
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 25,
  },

  skipText: {
    color: '#000',
    fontSize: 16,
    fontWeight: 'bold',
  },

});

export default YouTubeSplash;

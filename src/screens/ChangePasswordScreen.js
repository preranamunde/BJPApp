import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ActivityIndicator,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import Icon from 'react-native-vector-icons/MaterialIcons';
import EncryptedStorage from 'react-native-encrypted-storage';
import ConfigService from '../services/ConfigService';
import ApiService from '../services/ApiService';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getCurrentUserRole } from '../../App';
const getLeaderMobileForApi = async (caller) => {
  let mobile = '';
  try {
    mobile = (await EncryptedStorage.getItem('OWNER_MOBILE')) || '';
    if (!String(mobile).trim()) {
      const infoStr = await EncryptedStorage.getItem('AppOwnerInfo');
      const info = infoStr ? JSON.parse(infoStr) : {};
      mobile =
        info.client_mobile || info.mobile_no || info.mobile ||
        info.regd_mobile_no || info.regdMobileNo || info.mobile_number || '';
    }
  } catch (e) {
    console.error(`[${caller}] owner mobile lookup failed:`, e);
  }
  mobile = String(mobile).trim();
  console.log(`>>> [${caller}] SENDING leader_regd_mobile_no =`, mobile);
  return mobile;
};

const getFreshEmail = async () => {
  const cu = await getCurrentUserRole();
  const email =
    cu.loggedin_email ||
    cu.email ||
    cu.user_email_id ||
    (await AsyncStorage.getItem('userEmail')) ||
    (await EncryptedStorage.getItem('LOGGED_IN_EMAIL')) ||
    '';
  return String(email).trim().toLowerCase();
};
const ChangePasswordScreen = ({ navigation }) => {
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  
  // Password visibility toggles
  const [showOldPassword, setShowOldPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  // Validation function
  const validatePasswords = () => {
    if (!oldPassword.trim()) {
      Alert.alert('Validation Error', 'Please enter your old password');
      return false;
    }

    if (!newPassword.trim()) {
      Alert.alert('Validation Error', 'Please enter a new password');
      return false;
    }

    if (newPassword.length < 6) {
      Alert.alert('Validation Error', 'New password must be at least 6 characters long');
      return false;
    }

    if (!confirmPassword.trim()) {
      Alert.alert('Validation Error', 'Please confirm your new password');
      return false;
    }

    if (newPassword !== confirmPassword) {
      Alert.alert('Validation Error', 'New password and confirm password do not match');
      return false;
    }

    if (oldPassword === newPassword) {
      Alert.alert('Validation Error', 'New password must be different from old password');
      return false;
    }

    return true;
  };

  // Handle password change
// Enhanced handleChangePassword with access token and app key in headers
const handleChangePassword = async () => {
  if (!validatePasswords()) return;

  setLoading(true);
  try {
    const mobileNo = await getLeaderMobileForApi('changePassword'); // OWNER mobile
    const loggedInEmail = await getFreshEmail();                    // USER email

    console.log('📧 Email:', loggedInEmail);

    if (!loggedInEmail || !mobileNo) {
      Alert.alert(
        'Error',
        'Unable to retrieve your account credentials. Please log out and log in again.\n\n' +
        `Email found: ${loggedInEmail || 'No'}\n` +
        `Mobile found: ${mobileNo || 'No'}`
      );
      return;
    }

    const baseUrl = await ConfigService.getBaseUrl();
    const apiUrl = `${baseUrl}/api/profile/cp`;

    const requestPayload = {
      leader_regd_mobile_no: mobileNo,
      user_email_id: loggedInEmail,
      opassword: oldPassword,
      npassword: newPassword,
    };

    console.log('📤 cp body:', { ...requestPayload, opassword: '***', npassword: '***' });

    // ApiService adds Authorization, x-app-key and device headers itself
    const result = await ApiService.authPut(apiUrl, requestPayload);
    console.log('📥 Change password response:', JSON.stringify(result));

    if (result.success) {
      Alert.alert('Success', 'Password changed successfully!', [
        {
          text: 'OK',
          onPress: () => {
            setOldPassword('');
            setNewPassword('');
            setConfirmPassword('');
            navigation.goBack();
          },
        },
      ]);
    } else {
      Alert.alert(
        'Change Password Failed',
        result.message || 'Unable to change password. Please check your old password and try again.'
      );
    }
  } catch (error) {
    console.error('❌ Error changing password:', error);
    Alert.alert('Error', error.message || 'An error occurred. Please try again later.');
  } finally {
    setLoading(false);
  }
};
  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScrollView 
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity
            style={styles.backButton}
            onPress={() => navigation.goBack()}
          >
            <Icon name="arrow-back" size={24} color="#e16e2b" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Change Password</Text>
          <View style={styles.placeholder} />
        </View>

        {/* Info Card */}
        <View style={styles.infoCard}>
          <Icon name="info" size={20} color="#3498db" />
          <Text style={styles.infoText}>
            Your new password must be at least 6 characters long and different from your old password.
          </Text>
        </View>

        {/* Old Password Input */}
        <View style={styles.inputGroup}>
          <Text style={styles.label}>Old Password *</Text>
          <View style={styles.inputContainer}>
            <Icon name="lock-outline" size={20} color="#7f8c8d" style={styles.inputIcon} />
            <TextInput
              style={styles.input}
              placeholder="Enter your old password"
              placeholderTextColor="#bdc3c7"
              value={oldPassword}
              onChangeText={setOldPassword}
              secureTextEntry={!showOldPassword}
              autoCapitalize="none"
              autoCorrect={false}
            />
            <TouchableOpacity
              style={styles.eyeIcon}
              onPress={() => setShowOldPassword(!showOldPassword)}
            >
              <Icon
                name={showOldPassword ? 'visibility' : 'visibility-off'}
                size={20}
                color="#7f8c8d"
              />
            </TouchableOpacity>
          </View>
        </View>

        {/* New Password Input */}
        <View style={styles.inputGroup}>
          <Text style={styles.label}>New Password *</Text>
          <View style={styles.inputContainer}>
            <Icon name="lock" size={20} color="#7f8c8d" style={styles.inputIcon} />
            <TextInput
              style={styles.input}
              placeholder="Enter your new password"
              placeholderTextColor="#bdc3c7"
              value={newPassword}
              onChangeText={setNewPassword}
              secureTextEntry={!showNewPassword}
              autoCapitalize="none"
              autoCorrect={false}
            />
            <TouchableOpacity
              style={styles.eyeIcon}
              onPress={() => setShowNewPassword(!showNewPassword)}
            >
              <Icon
                name={showNewPassword ? 'visibility' : 'visibility-off'}
                size={20}
                color="#7f8c8d"
              />
            </TouchableOpacity>
          </View>
        </View>

        {/* Confirm Password Input */}
        <View style={styles.inputGroup}>
          <Text style={styles.label}>Confirm New Password *</Text>
          <View style={styles.inputContainer}>
            <Icon name="lock" size={20} color="#7f8c8d" style={styles.inputIcon} />
            <TextInput
              style={styles.input}
              placeholder="Re-enter your new password"
              placeholderTextColor="#bdc3c7"
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              secureTextEntry={!showConfirmPassword}
              autoCapitalize="none"
              autoCorrect={false}
            />
            <TouchableOpacity
              style={styles.eyeIcon}
              onPress={() => setShowConfirmPassword(!showConfirmPassword)}
            >
              <Icon
                name={showConfirmPassword ? 'visibility' : 'visibility-off'}
                size={20}
                color="#7f8c8d"
              />
            </TouchableOpacity>
          </View>
        </View>

        {/* Password Requirements */}
        <View style={styles.requirementsCard}>
          <Text style={styles.requirementsTitle}>Password Requirements:</Text>
          <View style={styles.requirementItem}>
            <Icon 
              name={newPassword.length >= 6 ? 'check-circle' : 'radio-button-unchecked'} 
              size={16} 
              color={newPassword.length >= 6 ? '#27ae60' : '#bdc3c7'} 
            />
            <Text style={styles.requirementText}>At least 6 characters</Text>
          </View>
          <View style={styles.requirementItem}>
            <Icon 
              name={newPassword !== oldPassword && newPassword.length > 0 ? 'check-circle' : 'radio-button-unchecked'} 
              size={16} 
              color={newPassword !== oldPassword && newPassword.length > 0 ? '#27ae60' : '#bdc3c7'} 
            />
            <Text style={styles.requirementText}>Different from old password</Text>
          </View>
          <View style={styles.requirementItem}>
            <Icon 
              name={newPassword === confirmPassword && newPassword.length > 0 ? 'check-circle' : 'radio-button-unchecked'} 
              size={16} 
              color={newPassword === confirmPassword && newPassword.length > 0 ? '#27ae60' : '#bdc3c7'} 
            />
            <Text style={styles.requirementText}>Passwords match</Text>
          </View>
        </View>

        {/* Save Button */}
        <TouchableOpacity
          style={[styles.saveButton, loading && styles.saveButtonDisabled]}
          onPress={handleChangePassword}
          disabled={loading}
          activeOpacity={0.7}
        >
          {loading ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <>
              <Icon name="check-circle" size={20} color="#fff" />
              <Text style={styles.saveButtonText}>Save Password</Text>
            </>
          )}
        </TouchableOpacity>

        {/* Cancel Button */}
        <TouchableOpacity
          style={styles.cancelButton}
          onPress={() => navigation.goBack()}
          disabled={loading}
          activeOpacity={0.7}
        >
          <Text style={styles.cancelButtonText}>Cancel</Text>
        </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f8f9fa',
  },
  scrollContent: {
    padding: 20,
    paddingBottom: 40,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 20,
    paddingVertical: 10,
  },
  backButton: {
    padding: 8,
    borderRadius: 8,
    backgroundColor: '#fff',
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  headerTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#2c3e50',
  },
  placeholder: {
    width: 40,
  },
  infoCard: {
    flexDirection: 'row',
    backgroundColor: '#e3f2fd',
    padding: 15,
    borderRadius: 12,
    marginBottom: 25,
    borderLeftWidth: 4,
    borderLeftColor: '#3498db',
  },
  infoText: {
    flex: 1,
    fontSize: 14,
    color: '#2c3e50',
    marginLeft: 10,
    lineHeight: 20,
  },
  inputGroup: {
    marginBottom: 20,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    color: '#34495e',
    marginBottom: 8,
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#ddd',
    paddingHorizontal: 15,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
  },
  inputIcon: {
    marginRight: 10,
  },
  input: {
    flex: 1,
    height: 50,
    fontSize: 16,
    color: '#2c3e50',
  },
  eyeIcon: {
    padding: 5,
  },
  requirementsCard: {
    backgroundColor: '#fff',
    padding: 15,
    borderRadius: 12,
    marginBottom: 25,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
  },
  requirementsTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#2c3e50',
    marginBottom: 12,
  },
  requirementItem: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  requirementText: {
    fontSize: 14,
    color: '#7f8c8d',
    marginLeft: 10,
  },
  saveButton: {
    backgroundColor: '#e16e2b',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
    borderRadius: 12,
    marginBottom: 12,
    elevation: 3,
    shadowColor: '#e16e2b',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
  },
  saveButtonDisabled: {
    backgroundColor: '#bdc3c7',
    elevation: 0,
  },
  saveButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
    marginLeft: 8,
  },
  cancelButton: {
    backgroundColor: '#ecf0f1',
    padding: 16,
    borderRadius: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#bdc3c7',
  },
  cancelButtonText: {
    color: '#7f8c8d',
    fontSize: 16,
    fontWeight: '600',
  },
});

export default ChangePasswordScreen;
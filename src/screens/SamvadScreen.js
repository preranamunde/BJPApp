import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  TextInput,
  Alert,
  Dimensions,
  BackHandler,
  ActivityIndicator,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import EncryptedStorage from 'react-native-encrypted-storage';
import { useFocusEffect } from '@react-navigation/native';
import ConfigService from '../services/ConfigService';
import ApiService from '../services/ApiService';
import styles from '../styles/Samvadstyles';
import DeviceService from '../services/DeviceService';
import { useTranslation } from '../context/TranslationContext';
import TranslatableText from '../components/TranslatableText';

const { width } = Dimensions.get('window');

const SamvadScreen = ({ route, navigation }) => {

  const { 
  currentLanguage, 
  changeLanguage, 
  isTranslating, 
  setIsTranslating,
  availableLanguages 
} = useTranslation();

const fontSize = 16;
  const [activeMainTab, setActiveMainTab] = useState(null);
  const [activeSubTab, setActiveSubTab] = useState(null);
  const [focusedField, setFocusedField] = useState(null);
  const [isUserLoggedIn, setIsUserLoggedIn] = useState(false);
  const [showRegistrationSuccess, setShowRegistrationSuccess] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isLoadingData, setIsLoadingData] = useState(false);
  const [submittedData, setSubmittedData] = useState([]);
  const [userRole, setUserRole] = useState('user');

  // Add admin status filter states
const [selectedStatus, setSelectedStatus] = useState('Open');
const [isStatusDropdownOpen, setIsStatusDropdownOpen] = useState(false);
const [appointments, setAppointments] = useState([]);


// ---- STATUS HELPERS ----
// Appointments: Open, In Progress, Rejected, Resolved, Cancelled
// Grievance/Appeal/Complaint: Open, In-Progress, Rejected, Resolved, Closed
const getStatusOptions = () => {
  if (activeMainTab === 'APPOINTMENT') {
    return [
      { label: 'Open', value: 'Open' },
      { label: 'In Progress', value: 'In Progress' },
      { label: 'Resolved', value: 'Resolved' },
      { label: 'Rejected', value: 'Rejected' },
      { label: 'Cancelled', value: 'Cancelled' },
    ];
  }
  return [
    { label: 'Open', value: 'Open' },
    { label: 'In Progress', value: 'In Progress' },
    { label: 'Resolved', value: 'Resolved' },
    { label: 'Rejected', value: 'Rejected' },
    { label: 'Closed', value: 'Closed' },
  ];
};

// ⚠️ Set to false if your backend expects "In Progress" (with space) for grievances too
const GRIEVANCE_USES_HYPHEN_IN_PROGRESS = true;

// Converts the UI label to the value the backend expects
const toApiStatus = (status) => {
  if (
    activeMainTab !== 'APPOINTMENT' &&
    GRIEVANCE_USES_HYPHEN_IN_PROGRESS &&
    status === 'In Progress'
  ) {
    return 'In-Progress';
  }
  return status;
};

// "In-Progress", "in progress", "IN_PROGRESS" all become "inprogress"
const normalizeStatus = (s) =>
  (s || '').toString().toLowerCase().replace(/[\s\-_]/g, '');

// Handles [ ... ] or { data: [ ... ] } or { appointments: [ ... ] } etc.
const extractRecords = (responseData) => {
  if (Array.isArray(responseData)) return responseData;
  if (responseData && typeof responseData === 'object') {
    const arr = [
      responseData.data,
      responseData.results,
      responseData.records,
      responseData.appointments,
      responseData.grievances,
    ].find(Array.isArray);
    if (arr) return arr;
    if (responseData.regn_no || responseData._id) return [responseData];
  }
  return [];
};

// Add this function to check user role
const checkUserRole = async () => {
  try {
    const role = await EncryptedStorage.getItem('USER_ROLE') || 'user';
    setUserRole(role);
    console.log('Current user role:', role);
    return role;
  } catch (error) {
    console.error('Error checking user role:', error);
    setUserRole('user');
    return 'user';
  }
};

  // FIXED: Separate pincode verification states for each tab
  const [pincodeVerificationStates, setPincodeVerificationStates] = useState({
    APPEAL: 'input',
    APPOINTMENT: 'input',
    GRIEVANCE: 'input',
    COMPLAINTS: 'input'
  });
  
  const [pincodeVerifiedStates, setPincodeVerifiedStates] = useState({
    APPEAL: false,
    APPOINTMENT: false,
    GRIEVANCE: false,
    COMPLAINTS: false
  });

  // User info from AppOwnerInfo and login
  const [userInfo, setUserInfo] = useState({
    leaderMobile: '',
    userEmail: ''
  });

  // Check login status whenever screen comes into focus
  useFocusEffect(
    React.useCallback(() => {
      checkLoginStatus();
      getUserInfo();
        checkUserRole(); // Add this line
        DeviceService.initializeDeviceIP();
    }, [])
  );

  // FIXED: Enhanced getUserInfo function with better error handling and multiple storage checks
// Enhanced getUserInfo function with better email handling
// Complete solution for email handling
const getCorrectUserEmail = async () => {
  try {
    console.log('Getting correct user email...');
    
    // Method 1: Check login response for the exact email used to login
    try {
      const loginResponseStr = await AsyncStorage.getItem('loginResponse');
      if (loginResponseStr) {
        const loginResponse = JSON.parse(loginResponseStr);
        console.log('Login response found:', loginResponse);
        
        // Try different email fields from login response
        const possibleEmails = [
          loginResponse.user?.email,
          loginResponse.email,
          loginResponse.user_email,
          loginResponse.user?.user_email,
          loginResponse.user?.email_id
        ];
        
        const validEmail = possibleEmails.find(email => {
          if (!email || typeof email !== 'string') return false;
          return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
        });
        
        if (validEmail) {
          // CRITICAL: Always normalize email
          const cleanEmail = validEmail.trim().toLowerCase();
          console.log('Found valid email from login response:', cleanEmail);
          await AsyncStorage.setItem('userEmail', cleanEmail);
          return cleanEmail;
        }
      }
    } catch (error) {
      console.log('Error checking login response:', error);
    }
    
    // Method 2: Check stored email values with normalization
    const storedEmails = [
      await AsyncStorage.getItem('userEmail'),
      await AsyncStorage.getItem('user_email_id'), 
      await AsyncStorage.getItem('email'),
      await EncryptedStorage.getItem('LOGGED_IN_EMAIL'),
    ];
    
    const validStoredEmail = storedEmails.find(email => {
      if (!email || typeof email !== 'string') return false;
      return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
    });
    
    if (validStoredEmail) {
      const cleanEmail = validStoredEmail.trim().toLowerCase();
      console.log('Found valid stored email:', cleanEmail);
      // Re-save the normalized version
      await AsyncStorage.setItem('userEmail', cleanEmail);
      return cleanEmail;
    }
    
    console.warn('No valid email found in any storage location');
    return null;
    
  } catch (error) {
    console.error('Error in getCorrectUserEmail:', error);
    return null;
  }
};
const normalizeRequestType = (type) => {
  if (!type) return '';
  const t = type.toString().trim().toLowerCase();
  if (t === 'complaint' || t === 'complaints') return 'complaints';
  return t; // 'appeal', 'grievance', 'appointment' already fine
};
// Updated getUserInfo function
// Enhanced getUserInfo with extensive debugging
const getUserInfo = async () => {
  try {
    console.log('=== ENHANCED USER INFO DEBUGGING ===');

    // Get LEADER mobile number
    let leaderMobile = '';
    try {
      leaderMobile = (await EncryptedStorage.getItem('OWNER_MOBILE')) || '';
      
      if (!leaderMobile) {
        const appOwnerInfo = await EncryptedStorage.getItem('AppOwnerInfo');
        if (appOwnerInfo) {
          const ownerInfo = JSON.parse(appOwnerInfo);
          leaderMobile = (
            ownerInfo.client_mobile ||
            ownerInfo.mobile ||
            ownerInfo.regd_mobile_no ||
            ownerInfo.mobile_no ||
            ''
          ).toString();
        }
      }

      if (!leaderMobile) {
        const legacyAppOwnerInfo = await AsyncStorage.getItem('appOwnerInfo');
        if (legacyAppOwnerInfo) {
          const ownerInfo = JSON.parse(legacyAppOwnerInfo);
          leaderMobile = (
            ownerInfo.client_mobile ||
            ownerInfo.mobile ||
            ownerInfo.regd_mobile_no ||
            ''
          ).toString();
        }
      }

      leaderMobile = leaderMobile.toString().trim();
    } catch (error) {
      console.warn('Error retrieving leader mobile:', error.message);
    }

    // Get USER email with comprehensive checking
    let userEmail = '';
    
    const emailSources = [
      { key: 'userEmail', storage: AsyncStorage, label: 'AsyncStorage.userEmail' },
      { key: 'user_email_id', storage: AsyncStorage, label: 'AsyncStorage.user_email_id' },
      { key: 'email', storage: AsyncStorage, label: 'AsyncStorage.email' },
      { key: 'LOGGED_IN_EMAIL', storage: EncryptedStorage, label: 'EncryptedStorage.LOGGED_IN_EMAIL' },
      { key: 'USER_EMAIL', storage: EncryptedStorage, label: 'EncryptedStorage.USER_EMAIL' }
    ];
    
    for (const source of emailSources) {
      try {
        const email = await source.storage.getItem(source.key);
        console.log(`${source.label}:`, email);
        
        if (email && validateEmail(email)) {
          userEmail = email.trim().toLowerCase();
          console.log(`Found valid email in ${source.label}: ${userEmail}`);
          break;
        }
      } catch (error) {
        console.warn(`Error checking ${source.label}:`, error.message);
      }
    }
    
    // Check login response if still no email
    if (!userEmail) {
      try {
        const loginResponseStr = await AsyncStorage.getItem('loginResponse');
        if (loginResponseStr) {
          const loginResponse = JSON.parse(loginResponseStr);
          
          const possibleEmails = [
            loginResponse.user?.email,
            loginResponse.email,
            loginResponse.user_email,
            loginResponse.user?.user_email,
            loginResponse.user?.email_id
          ];
          
          const validEmail = possibleEmails.find(email => validateEmail(email));
          
          if (validEmail) {
            userEmail = validEmail.trim().toLowerCase();
            console.log('Found valid email from login response:', userEmail);
            await AsyncStorage.setItem('userEmail', userEmail);
          }
        }
      } catch (error) {
        console.warn('Error checking loginResponse for email:', error.message);
      }
    }

    const userInfoData = {
      leaderMobile: leaderMobile || '',
      userEmail: userEmail || '',
    };

    console.log('=== FINAL USER INFO RESULT ===');
    console.log('Leader Mobile:', userInfoData.leaderMobile);
    console.log('User Email:', userInfoData.userEmail);
    console.log('Email Valid:', validateEmail(userInfoData.userEmail));
    console.log('Leader Mobile Valid:', userInfoData.leaderMobile.length >= 10);

    if (!userInfoData.leaderMobile) {
      console.error('CRITICAL: No leader mobile found');
    }
    
    if (!userInfoData.userEmail) {
      console.error('CRITICAL: No user email found');
    }

    setUserInfo(userInfoData);
    return userInfoData;
  } catch (error) {
    console.error('Error getting user info:', error);
    const fallbackUserInfo = { leaderMobile: '', userEmail: '' };
    setUserInfo(fallbackUserInfo);
    return fallbackUserInfo;
  }
};

const validateEmail = (email) => {
  if (!email || typeof email !== 'string') {
    console.log('Email validation failed: email is null, undefined, or not a string');
    return false;
  }
  
  const trimmedEmail = email.trim();
  if (trimmedEmail.length === 0) {
    console.log('Email validation failed: email is empty after trimming');
    return false;
  }
  
  const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
  const isValid = emailRegex.test(trimmedEmail);
  
  console.log(`Email validation: "${trimmedEmail}" - ${isValid ? 'VALID' : 'INVALID'}`);
  return isValid;
};

 // Add this debug function to trace the exact email being sent
const debugUserInfo = async () => {
  console.log('=== DEBUGGING USER INFO ===');
  
  // Check all storage locations
  const asyncStorageEmail = await AsyncStorage.getItem('userEmail');
  const asyncStorageUserId = await AsyncStorage.getItem('user_email_id');
  const encryptedEmail = await EncryptedStorage.getItem('LOGGED_IN_EMAIL');
  const userData = await AsyncStorage.getItem('userData');
  const loginResponse = await AsyncStorage.getItem('loginResponse');
  
  console.log('Storage Check:');
  console.log('- AsyncStorage.userEmail:', asyncStorageEmail);
  console.log('- AsyncStorage.user_email_id:', asyncStorageUserId);
  console.log('- EncryptedStorage.LOGGED_IN_EMAIL:', encryptedEmail);
  console.log('- userData exists:', !!userData);
  console.log('- loginResponse exists:', !!loginResponse);
  
  if (userData) {
    try {
      const parsedUserData = JSON.parse(userData);
      console.log('- userData.email:', parsedUserData.email);
    } catch (e) {
      console.log('- userData parse error:', e.message);
    }
  }
  
  const currentUserInfo = await getUserInfo();
  console.log('Final getUserInfo result:', currentUserInfo);
  
  // Show alert with the actual email being sent
  Alert.alert(
    'Debug: Email Being Sent',
    `Email: "${currentUserInfo.userEmail}"\nMobile: "${currentUserInfo.leaderMobile}"\n\nCheck console for full details.`
  );
};




  // Handle back button for logged in users
  useEffect(() => {
    if (isUserLoggedIn) {
      const backAction = () => {
        Alert.alert(
          "Exit App", 
          "Are you sure you want to exit?", 
          [
            {
              text: "Cancel",
              onPress: () => null,
              style: "cancel"
            },
            { 
              text: "YES", 
              onPress: () => BackHandler.exitApp() 
            }
          ]
        );
        return true;
      };

      const backHandler = BackHandler.addEventListener("hardwareBackPress", backAction);
      return () => backHandler.remove();
    }
  }, [isUserLoggedIn]);

  const checkLoginStatus = async () => {
    try {
      const loginStatus = await AsyncStorage.getItem('isLoggedin');
      const isLoggedIn = loginStatus === 'TRUE';
      
      global.isUserLoggedin = isLoggedIn;
      setIsUserLoggedIn(isLoggedIn);
      
      console.log('Login status:', isLoggedIn);
    } catch (error) {
      console.error('Error checking login status:', error);
      global.isUserLoggedin = false;
      setIsUserLoggedIn(false);
    }
  };

  // FIXED: Updated getAuthHeaders to include request type
  const getAuthHeaders = async (requestType = null) => {
    try {
      const accessToken = await AsyncStorage.getItem('userAccessToken') ||
                         await AsyncStorage.getItem('jwt_token') ||
                         await EncryptedStorage.getItem('ACCESS_TOKEN');

      const appKey = await EncryptedStorage.getItem('APP_KEY');

      console.log('Auth Headers Debug:', {
        hasAccessToken: !!accessToken,
        hasAppKey: !!appKey,
        accessTokenLength: accessToken?.length || 0,
        appKeyLength: appKey?.length || 0,
        requestType: requestType
      });

      if (!accessToken) {
        throw new Error('Access token not found');
      }

      if (!appKey) {
        throw new Error('App key not found');
      }

      const headers = {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'Authorization': `Bearer ${accessToken}`,
        'x-app-key': appKey,
      };

      // Add request type to headers if provided
      if (requestType) {
        headers['x-request-type'] = requestType;
      }

      return headers;
    } catch (error) {
      console.error('Error getting auth headers:', error);
      throw error;
    }
  };

  // Handle navigation parameters
  useEffect(() => {
    if (route?.params) {
      const { initialTab, initialSubTab, registrationSuccess, fromRegistration } = route.params;
      
      if (initialTab) {
        setActiveMainTab(initialTab);
      }
      if (initialSubTab) {
        setActiveSubTab(initialSubTab);
      }
      
      if (registrationSuccess || fromRegistration) {
        setShowRegistrationSuccess(true);
        setTimeout(() => {
          setShowRegistrationSuccess(false);
          navigation.setParams({ 
            registrationSuccess: undefined, 
            fromRegistration: undefined 
          });
        }, 4000);
      }
    }
  }, [route?.params]);

useEffect(() => {
  if (
    ['APPEAL', 'GRIEVANCE', 'COMPLAINTS', 'APPOINTMENT'].includes(activeMainTab) &&
    isUserLoggedIn &&
    (activeSubTab === 'PREVIEW' || activeSubTab === 'LIST')
  ) {
    if (userRole === 'admin') {
      loadDataByStatus(selectedStatus);
    } else {
      loadSubmittedData();
    }
  }
}, [activeMainTab, activeSubTab, isUserLoggedIn, userRole]);

  const [formDataByTab, setFormDataByTab] = useState({
    APPEAL: {
      mobile: '',
      name: '',
      fatherHusbandName: '',
      address: '',
      pincode: '',
      district: '',
      state: '',
      purpose: '',
      requestedDate: '',
      declarationAccepted: false,
    },
    APPOINTMENT: {
      mobile: '',
      name: '',
      fatherHusbandName: '',
      address: '',
      pincode: '',
      district: '',
      state: '',
      purpose: '',
      requestedDate: '',
      declarationAccepted: false,
    },
    GRIEVANCE: {
      mobile: '',
      name: '',
      fatherHusbandName: '',
      address: '',
      pincode: '',
      district: '',
      state: '',
      purpose: '',
      requestedDate: '',
      declarationAccepted: false,
    },
    COMPLAINTS: {
      mobile: '',
      name: '',
      fatherHusbandName: '',
      address: '',
      pincode: '',
      district: '',
      state: '',
      purpose: '',
      requestedDate: '',
      declarationAccepted: false,
    },
  });

  const mainTabs = ['APPEAL', 'APPOINTMENT', 'GRIEVANCE', 'COMPLAINTS'];
// Dynamic sub-tabs based on user role
const getSubTabs = () => {
  if (userRole === 'admin') {
    return ['LIST', 'PREVIEW'];
  } else {
    return ['ADD', 'PREVIEW', 'LIST'];
  }
};

const subTabs = getSubTabs();

const handleMainTabClick = (tab) => {
  setActiveMainTab(tab);
  setSelectedStatus('Open');
  setIsStatusDropdownOpen(false);
  setSubmittedData([]);

  if (!isUserLoggedIn) {
    setActiveSubTab('ADD');
  } else if (userRole === 'admin') {
    setActiveSubTab('LIST');
  } else {
    setActiveSubTab('ADD');
  }
};

const handleSubTabClick = (subTab) => {
  // For non-logged users, only allow ADD
  if (!isUserLoggedIn && subTab !== 'ADD') {
    return;
  }
  
  // For admin users, don't allow ADD tab
  if (userRole === 'admin' && subTab === 'ADD') {
    return;
  }
  
  setActiveSubTab(subTab);
};

  const getCurrentFormData = () => activeMainTab ? formDataByTab[activeMainTab] : {};

  const handleChange = (field, value) => {
    if (!activeMainTab) return;
    
    // FIXED: Reset pincode verification for current tab only when pincode changes
    if (field === 'pincode' && value !== getCurrentFormData().pincode) {
      setPincodeVerificationStates(prev => ({
        ...prev,
        [activeMainTab]: 'input'
      }));
      
      setPincodeVerifiedStates(prev => ({
        ...prev,
        [activeMainTab]: false
      }));
      
      // Clear district and state fields when pincode changes
      if (value.length !== 6) {
        setFormDataByTab(prev => ({
          ...prev,
          [activeMainTab]: {
            ...prev[activeMainTab],
            [field]: value,
            district: '',
            state: '',
          }
        }));
        return;
      }
    }
    
    setFormDataByTab(prev => ({
      ...prev,
      [activeMainTab]: {
        ...prev[activeMainTab],
        [field]: value
      }
    }));
  };

  // FIXED: Pincode verification function now works per tab
  const handlePincodeVerification = async () => {
    const currentFormData = getCurrentFormData();
    
    if (!currentFormData.pincode || currentFormData.pincode.length !== 6) {
      Alert.alert('Error', 'Please enter a valid 6-digit pincode');
      return;
    }

    setPincodeVerificationStates(prev => ({
      ...prev,
      [activeMainTab]: 'loading'
    }));

    try {
      const baseUrl = await ConfigService.getBaseUrl();
      const result = await ApiService.get(`${baseUrl}/api/pincodes/${currentFormData.pincode}`);

      if (result.success && result.data && result.data.length > 0) {
        console.log('Pincode API Response:', result.data);

        const data = result.data[0];
        const district = data?.district || '';
        const state = data?.statename || '';

        if (district && state) {
          setFormDataByTab(prev => ({
            ...prev,
            [activeMainTab]: {
              ...prev[activeMainTab],
              district,
              state,
            }
          }));

          setPincodeVerifiedStates(prev => ({
            ...prev,
            [activeMainTab]: true
          }));

          setPincodeVerificationStates(prev => ({
            ...prev,
            [activeMainTab]: 'verified'
          }));
        } else {
          setPincodeVerificationStates(prev => ({
            ...prev,
            [activeMainTab]: 'error'
          }));
          Alert.alert('Error', 'Enter a valid pincode.');
        }
      } else {
        setPincodeVerificationStates(prev => ({
          ...prev,
          [activeMainTab]: 'error'
        }));
        Alert.alert('Error', result.message || 'Enter a valid pincode.');
      }
    } catch (error) {
      console.error('Pincode Fetch Error:', error);
      setPincodeVerificationStates(prev => ({
        ...prev,
        [activeMainTab]: 'error'
      }));
      Alert.alert('Error', 'Something went wrong. Please try again.');
    }
  };

  const getFormHeader = () => {
    switch (activeMainTab) {
      case 'APPEAL':
        return 'Raise an Appeal';
      case 'APPOINTMENT':
        return 'Book an Appointment';
      case 'GRIEVANCE':
        return 'Raise a Grievance';
      case 'COMPLAINTS':
        return 'Raise a Complaint';
      default:
        return '';
    }
  };

  const getPurposeLabel = () => {
    switch (activeMainTab) {
      case 'APPEAL':
        return 'Description';
      case 'APPOINTMENT':
        return 'Purpose Of Meeting';
      case 'GRIEVANCE':
        return 'Description';
      case 'COMPLAINTS':
        return 'Description';
      default:
        return '';
    }
  };

  const getRequestType = () => {
    switch (activeMainTab) {
      case 'APPEAL':
        return 'Appeal';
      case 'GRIEVANCE':
        return 'Grievance';
      case 'COMPLAINTS':
        return 'Complaints';
      default:
        return activeMainTab;
    }
  };
    // Lowercase version used ONLY for API request_type query params/body
  // (backend stores/matches lowercase: 'appeal', 'grievance', 'complaints')
  const getApiRequestType = () => {
  switch (activeMainTab) {
    case 'APPEAL':
      return 'appeal';
    case 'GRIEVANCE':
      return 'grievance';
    case 'COMPLAINTS':
      return 'complaint';   // ✅ singular, matches backend
    case 'APPOINTMENT':
      return 'appointment';
    default:
      return '';
  }
};

  const validateForm = () => {
    const currentFormData = getCurrentFormData();
    
    if (!currentFormData.mobile || currentFormData.mobile.length !== 10) {
      Alert.alert('Error', 'Please enter a valid 10-digit mobile number.');
      return false;
    }
    
    if (!currentFormData.name || currentFormData.name.trim().length < 2) {
      Alert.alert('Error', 'Please enter a valid name.');
      return false;
    }
    
    if (!currentFormData.fatherHusbandName || currentFormData.fatherHusbandName.trim().length < 2) {
      Alert.alert('Error', 'Please enter father/husband name.');
      return false;
    }
    
    if (!currentFormData.address || currentFormData.address.trim().length < 10) {
      Alert.alert('Error', 'Please enter a complete address.');
      return false;
    }
    
    if (!currentFormData.pincode || currentFormData.pincode.length !== 6) {
      Alert.alert('Error', 'Please enter a valid 6-digit pincode.');
      return false;
    }

    // FIXED: Check if pincode is verified for current tab only
    if (!pincodeVerifiedStates[activeMainTab]) {
      Alert.alert('Error', 'Please verify your pincode first.');
      return false;
    }
    
    if (!currentFormData.district || currentFormData.district.trim().length < 2) {
      Alert.alert('Error', 'Please enter district name.');
      return false;
    }
    
    if (!currentFormData.state || currentFormData.state.trim().length < 2) {
      Alert.alert('Error', 'Please enter state name.');
      return false;
    }
    
    if (!currentFormData.purpose || currentFormData.purpose.trim().length < 10) {
      Alert.alert('Error', 'Please provide a detailed description (minimum 10 characters).');
      return false;
    }
    
    if (activeMainTab === 'APPOINTMENT' && (!currentFormData.requestedDate || currentFormData.requestedDate.trim().length < 8)) {
      Alert.alert('Error', 'Please enter a valid requested date.');
      return false;
    }
    
    if (!currentFormData.declarationAccepted) {
      Alert.alert('Error', 'Please accept the declaration to proceed.');
      return false;
    }
    
    return true;
  };

  // FIXED: Updated to include request type in headers
  const submitGrievance = async (grievanceData) => {
    try {
      console.log("Submitting grievance...", grievanceData);

      const headers = await getAuthHeaders(getRequestType()); // Pass request type
      const baseUrl = await ConfigService.getBaseUrl();
      const apiUrl = `${baseUrl}/api/grievances`;

      console.log("API URL:", apiUrl);
      console.log("Headers:", headers);
      console.log("Request payload:", JSON.stringify(grievanceData, null, 2));

      const response = await fetch(apiUrl, {
        method: "POST",
        headers: headers,
        body: JSON.stringify(grievanceData),
      });

      const status = response.status;
      console.log("Response Status:", status);

      const responseText = await response.text();
      console.log("Raw API Response:", responseText);

      let responseData = {};
      if (responseText) {
        try {
          responseData = JSON.parse(responseText);
        } catch (parseError) {
          console.error("Failed to parse response as JSON:", parseError);
          console.log("Response was not valid JSON:", responseText);
          
          return {
            success: false,
            message: `Server error (${status}): ${responseText.substring(0, 200)}`,
            status,
          };
        }
      }

      console.log("Parsed Grievance API Response:", responseData);

      if (response.ok) {
        return {
          success: true,
          data: responseData,
          status,
        };
      } else {
        return {
          success: false,
          message: responseData.message || 
                   responseData.error || 
                   responseData.details || 
                   `Request failed with status ${status}`,
          status,
          data: responseData,
        };
      }
    } catch (error) {
      console.error("Network Error submitting grievance:", error);
      return {
        success: false,
        message: error.message.includes('Network request failed') 
          ? "Cannot connect to server. Please check your internet connection."
          : "Network error. Please try again.",
        error: error.message,
      };
    }
  };

  // FIXED: Updated to include request type in headers
  const submitAppointment = async (appointmentData) => {
    try {
      console.log('Submitting appointment...', appointmentData);
      
      const headers = await getAuthHeaders('APPOINTMENT'); // Pass APPOINTMENT as request type
      const baseUrl = await ConfigService.getBaseUrl();
      const apiUrl = `${baseUrl}/api/appointments`;
      
      console.log('API URL:', apiUrl);
      console.log('Headers:', headers);

      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: headers,
        body: JSON.stringify(appointmentData),
      });

      const responseText = await response.text();
      console.log('Raw API Response:', responseText);

      let responseData;
      try {
        responseData = JSON.parse(responseText);
      } catch (parseError) {
        console.error('Failed to parse response as JSON:', parseError);
        return { 
          success: false, 
          message: 'Invalid response from server',
          status: response.status 
        };
      }

      console.log('Parsed Appointment API Response:', responseData);

      if (response.ok) {
        return { success: true, data: responseData };
      } else {
        return { 
          success: false, 
          message: responseData.message || responseData.error || 'Failed to submit appointment',
          status: response.status 
        };
      }
    } catch (error) {
      console.error('Error submitting appointment:', error);
      return { 
        success: false, 
        message: 'Network error. Please check your connection.',
        error: error.message 
      };
    }
  };



  // Add this debug function to see what email is being used

  // Updated loadSubmittedData function
// Updated loadSubmittedData function
// Updated loadSubmittedData function
// Corrected loadSubmittedData function - GET with body
// Updated loadSubmittedData function - GET with query parameters including request type
// Replace your existing loadSubmittedData function with this corrected version
const loadSubmittedData = async () => {
  try {
    setIsLoadingData(true);
    console.log('Starting loadSubmittedData with GET method...');

    const currentUserInfo = await getUserInfo();

    if (!currentUserInfo?.leaderMobile || !currentUserInfo?.userEmail) {
      Alert.alert('Missing Information', 'User information is missing.');
      setSubmittedData([]);
      return;
    }

    const cleanMobile = currentUserInfo.leaderMobile.toString().trim();
    const cleanEmail = currentUserInfo.userEmail.trim().toLowerCase();

    if (!validateEmail(cleanEmail)) {
      Alert.alert('Invalid Email', 'Your email format is invalid. Please logout and login again.');
      setSubmittedData([]);
      return;
    }

      const headers = await getAuthHeaders(getRequestType());
    const baseUrl = await ConfigService.getBaseUrl();
    const requestType = getApiRequestType();

    let apiUrl;

    if (activeMainTab === 'APPOINTMENT') {
      apiUrl = `${baseUrl}/api/appointments/?request_type=APPOINTMENT&leader_regd_mobile_no=${encodeURIComponent(cleanMobile)}&user_email_id=${encodeURIComponent(cleanEmail)}`;
    } else {
      apiUrl = `${baseUrl}/api/grievances/?request_type=${encodeURIComponent(requestType)}&leader_regd_mobile_no=${encodeURIComponent(cleanMobile)}&user_email_id=${encodeURIComponent(cleanEmail)}`;
    }

    console.log('API URL with query params:', apiUrl);
    console.log('Request Type being sent:', requestType);

    const response = await fetch(apiUrl, {
      method: 'GET',
      headers: {
        ...headers,
        'Accept': 'application/json',
        'Content-Type': 'application/json',
      },
    });

    console.log('Response status:', response.status);

    if (response.ok) {
      const responseText = await response.text();
      console.log('Success - Raw response:', responseText);

      try {
               const responseData = JSON.parse(responseText);
        const dataArray = Array.isArray(responseData) ? responseData : [responseData];
        let validData = dataArray.filter(item => item && typeof item === 'object');

        // 🔥 CLIENT-SIDE SAFETY FILTER — keeps only records matching the active tab
        // (needed because backend doesn't filter by request_type reliably,
        // and stored request_type casing is inconsistent)
        if (activeMainTab !== 'APPOINTMENT') {
          const expectedType = activeMainTab === 'COMPLAINTS' ? 'complaints' : activeMainTab.toLowerCase();

          // 🔍 TEMP DEBUG — remove once diagnosed
          console.log('=== TAB FILTER DEBUG ===');
          console.log('Active Tab:', activeMainTab);
          console.log('Expected Type:', expectedType);
          console.log('RAW request_type values:', validData.map(i => ({
            regn: i.regn_no || i.id,
            raw_request_type: i.request_type,
            normalized: normalizeRequestType(i.request_type)
          })));

          validData = validData.filter(
            item => normalizeRequestType(item.request_type) === expectedType
          );

          console.log('Count AFTER filter:', validData.length);
        }

        setSubmittedData(validData);

        if (validData.length === 0) {
          Alert.alert('No Data', `No ${requestType.toLowerCase()} found.`);
        } else {
          console.log(`Successfully loaded ${validData.length} ${requestType.toLowerCase()} record(s)`);
        }
      } catch (parseError) {
        console.error('JSON parsing error:', parseError);
        Alert.alert('Data Error', 'Invalid response format from server.');
        setSubmittedData([]);
      }

    } else {
      const errorText = await response.text();
      console.error('API Error:', {
        status: response.status,
        statusText: response.statusText,
        errorText: errorText,
      });

      let errorMessage = 'Failed to load data.';
      try {
        const errorData = JSON.parse(errorText);
        errorMessage = errorData.message || errorData.error || errorMessage;
      } catch (e) {
        errorMessage = errorText || errorMessage;
      }

      Alert.alert('Load Failed', `Status: ${response.status}\n${errorMessage}`);
      setSubmittedData([]);
    }

  } catch (error) {
    console.error('Network Error:', error);
    Alert.alert('Network Error', `Unable to connect: ${error.message}`);
    setSubmittedData([]);
  } finally {
    setIsLoadingData(false);
  }
};

// Alternative version if the main one doesn't work
const loadSubmittedDataAlternative = async () => {
  try {
    setIsLoadingData(true);
    console.log('Starting loadSubmittedData ALTERNATIVE with GET method...');

    const currentUserInfo = await getUserInfo();

    if (!currentUserInfo?.leaderMobile || !currentUserInfo?.userEmail) {
      Alert.alert('Missing Information', 'User information is missing.');
      setSubmittedData([]);
      return;
    }

    const cleanMobile = currentUserInfo.leaderMobile.toString().trim();
    const cleanEmail = currentUserInfo.userEmail.trim().toLowerCase();

    if (!validateEmail(cleanEmail)) {
      Alert.alert('Invalid Email', 'Your email format is invalid. Please logout and login again.');
      setSubmittedData([]);
      return;
    }

    const headers = await getAuthHeaders(getRequestType());
    const baseUrl = await ConfigService.getBaseUrl();
    const requestType = getRequestType();

    // Try without /search - just like appointments but for grievances
    const apiUrl = `${baseUrl}/api/grievances?request_type=${encodeURIComponent(requestType)}&leader_regd_mobile_no=${encodeURIComponent(cleanMobile)}&user_email_id=${encodeURIComponent(cleanEmail)}`;

    console.log('ALTERNATIVE API URL:', apiUrl);

    const response = await fetch(apiUrl, {
      method: 'GET',
      headers: {
        ...headers,
        'Accept': 'application/json',
        'Content-Type': 'application/json',
      },
    });

    console.log('ALTERNATIVE Response status:', response.status);

    if (response.ok) {
      const responseText = await response.text();
      console.log('ALTERNATIVE Success - Raw response:', responseText);
      
      try {
        const responseData = JSON.parse(responseText);
        const dataArray = Array.isArray(responseData) ? responseData : [responseData];
        const validData = dataArray.filter(item => item && typeof item === 'object');
        
        setSubmittedData(validData);

        if (validData.length === 0) {
          Alert.alert('No Data', `No ${requestType.toLowerCase()} found.`);
        } else {
          console.log(`ALTERNATIVE: Successfully loaded ${validData.length} ${requestType.toLowerCase()} record(s)`);
        }
      } catch (parseError) {
        console.error('ALTERNATIVE JSON parsing error:', parseError);
        Alert.alert('Data Error', 'Invalid response format from server.');
        setSubmittedData([]);
      }
    } else {
      const errorText = await response.text();
      console.error('ALTERNATIVE API Error:', errorText);
      Alert.alert('Load Failed', `Status: ${response.status}\nError: ${errorText}`);
      setSubmittedData([]);
    }
  } catch (error) {
    console.error('ALTERNATIVE Network Error:', error);
    Alert.alert('Network Error', `Unable to connect: ${error.message}`);
    setSubmittedData([]);
  } finally {
    setIsLoadingData(false);
  }
};





 // Updated loadAppointments function
// Updated loadAppointments function
// Corrected loadAppointments function - GET with query parameters
// Try different approaches to match your Postman exactly
// FINAL loadAppointments function - GET method with query parameters
const loadAppointments = async () => {
  try {
    setIsLoadingData(true);
    console.log('Starting loadAppointments with GET method...');

    const currentUserInfo = await getUserInfo();

    if (!currentUserInfo?.leaderMobile || !currentUserInfo?.userEmail) {
      Alert.alert('Missing Information', 'Unable to load appointments. User information not found.');
      setSubmittedData([]);
      return;
    }

    // Clean and validate parameters
    const cleanMobile = currentUserInfo.leaderMobile.toString().trim();
    const cleanEmail = currentUserInfo.userEmail.trim().toLowerCase();

    // Validate email format
    if (!validateEmail(cleanEmail)) {
      Alert.alert('Invalid Email', 'Your email format is invalid. Please logout and login again.');
      setSubmittedData([]);
      return;
    }

    console.log('Request params:', {
      request_type: 'APPOINTMENT',
      leader_regd_mobile_no: cleanMobile,
      user_email_id: cleanEmail
    });

    const headers = await getAuthHeaders('APPOINTMENT');
    const baseUrl = await ConfigService.getBaseUrl();

    // Construct GET URL with query parameters including request_type, email and mobile  
    const getUrl = `${baseUrl}/api/appointments/?request_type=APPOINTMENT&leader_regd_mobile_no=${encodeURIComponent(cleanMobile)}&user_email_id=${encodeURIComponent(cleanEmail)}`;
    
    console.log('GET URL:', getUrl);

    const response = await fetch(getUrl, {
      method: 'GET',
      headers: {
        ...headers,
        'Accept': 'application/json',
        'Content-Type': 'application/json',
      },
    });

    console.log('Response status:', response.status);

    if (response.ok) {
      const responseText = await response.text();
      console.log('Success - Raw response:', responseText);
      
      try {
        const responseData = JSON.parse(responseText);
        console.log('Parsed response data:', responseData);
        
        const dataArray = Array.isArray(responseData) ? responseData : [responseData];
        const validData = dataArray.filter(item => item && typeof item === 'object');
        
        setSubmittedData(validData);

        if (validData.length === 0) {
          Alert.alert('No Data', 'No appointments found for this user.');
        } else {
          console.log(`Successfully loaded ${validData.length} appointment(s)`);
        }

      } catch (parseError) {
        console.error('JSON parsing error:', parseError);
        Alert.alert('Data Error', 'Invalid response format from server.');
        setSubmittedData([]);
      }

    } else {
      const errorText = await response.text();
      console.error('API Error:', {
        status: response.status,
        statusText: response.statusText,
        errorText: errorText,
        requestParams: {
          request_type: 'APPOINTMENT',
          mobile: cleanMobile,
          email: cleanEmail
        }
      });

      let errorMessage = 'Failed to load appointments.';
      
      try {
        const errorData = JSON.parse(errorText);
        errorMessage = errorData.message || errorData.error || errorMessage;
      } catch (e) {
        errorMessage = errorText || errorMessage;
      }

      Alert.alert('Load Failed', `Status: ${response.status}\n${errorMessage}`);
      setSubmittedData([]);
    }

  } catch (networkError) {
    console.error('Network Error:', networkError);
    Alert.alert('Network Error', `Unable to connect to server: ${networkError.message}`);
    setSubmittedData([]);
  } finally {
    setIsLoadingData(false);
  }
};


// Alternative simplified version if you want minimal error handling
const loadAppointmentsSimple = async () => {
  try {
    setIsLoadingData(true);
    
    const currentUserInfo = await getUserInfo();
    if (!currentUserInfo?.leaderMobile || !currentUserInfo?.userEmail) {
      Alert.alert('Error', 'User information not found');
      return;
    }

    const cleanMobile = currentUserInfo.leaderMobile.toString().trim();
    const cleanEmail = currentUserInfo.userEmail.trim().toLowerCase();
    
    const headers = await getAuthHeaders('APPOINTMENT');
    const baseUrl = await ConfigService.getBaseUrl();
    
    const url = `${baseUrl}/api/appointments/?leader_regd_mobile_no=${encodeURIComponent(cleanMobile)}&user_email_id=${encodeURIComponent(cleanEmail)}`;
    
    const response = await fetch(url, {
      method: 'GET',
      headers: headers,
    });

    if (response.ok) {
      const data = await response.json();
      const dataArray = Array.isArray(data) ? data : [data];
      setSubmittedData(dataArray.filter(item => item && typeof item === 'object'));
    } else {
      throw new Error(`API Error: ${response.status}`);
    }

  } catch (error) {
    console.error('Error loading appointments:', error);
    Alert.alert('Error', 'Failed to load appointments');
    setSubmittedData([]);
  } finally {
    setIsLoadingData(false);
  }
};









// Add this function after loadAppointments function
// Updated loadDataByStatus function
const loadDataByStatus = async (status = selectedStatus) => {
  try {
    setIsLoadingData(true);
    console.log('Loading data by status:', status, 'tab:', activeMainTab);

    const currentUserInfo = await getUserInfo();

    if (!currentUserInfo?.leaderMobile || !currentUserInfo?.userEmail) {
      Alert.alert('Missing Information', 'Unable to load data. User information not found.');
      setSubmittedData([]);
      return;
    }

    const cleanMobile = currentUserInfo.leaderMobile.toString().trim();
    const cleanEmail = currentUserInfo.userEmail.trim().toLowerCase();

    if (!validateEmail(cleanEmail)) {
      Alert.alert('Invalid Email', 'Your email format is invalid.');
      setSubmittedData([]);
      return;
    }

    const baseUrl = await ConfigService.getBaseUrl();
    const isAppointment = activeMainTab === 'APPOINTMENT';
    const apiStatus = toApiStatus(status);

    // ✅ Same endpoints as Postman
    let apiUrl;
    if (isAppointment) {
      // Postman: "Get All Appointments by Status"
      apiUrl =
        `${baseUrl}/api/appointments/status/` +
        `?leader_regd_mobile_no=${encodeURIComponent(cleanMobile)}` +
        `&user_email_id=${encodeURIComponent(cleanEmail)}` +
        `&status=${encodeURIComponent(apiStatus)}`;
    } else {
      // Postman: "Get All AppGievComp Data by Request Type and Status"
      const requestType = getApiRequestType(); // appeal | grievance | complaint
      apiUrl =
        `${baseUrl}/api/grievances/status/` +
        `?leader_regd_mobile_no=${encodeURIComponent(cleanMobile)}` +
        `&user_email_id=${encodeURIComponent(cleanEmail)}` +
        `&request_type=${encodeURIComponent(requestType)}` +
        `&status=${encodeURIComponent(apiStatus)}`;
    }

    console.log('Status filter API URL:', apiUrl);

    const headers = await getAuthHeaders(isAppointment ? 'APPOINTMENT' : getRequestType());

    const response = await fetch(apiUrl, {
      method: 'GET',
      headers: {
        ...headers,
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
    });

    console.log('Status filter response status:', response.status);
    const responseText = await response.text();
    console.log('Status filter raw response:', responseText);

    if (response.ok) {
      try {
        const responseData = responseText ? JSON.parse(responseText) : [];
        let validData = extractRecords(responseData).filter(
          (item) => item && typeof item === 'object'
        );

        // Safety filter: keep only records of the active tab type
        if (!isAppointment) {
          const expectedType =
            activeMainTab === 'COMPLAINTS' ? 'complaints' : activeMainTab.toLowerCase();
          validData = validData.filter(
            (item) => normalizeRequestType(item.request_type) === expectedType
          );
        }

        // Safety filter: keep only records matching the selected status
        const wanted = normalizeStatus(apiStatus);
        validData = validData.filter(
          (item) => !item.status || normalizeStatus(item.status) === wanted
        );

        setSubmittedData(validData);

        if (validData.length === 0) {
          Alert.alert('No Data', `No ${getRequestType().toLowerCase()} found with status: ${status}`);
        } else {
          console.log(`Loaded ${validData.length} record(s) with status: ${status}`);
        }
      } catch (parseError) {
        console.error('JSON parsing error:', parseError);
        Alert.alert('Data Error', 'Invalid response format from server.');
        setSubmittedData([]);
      }
    } else {
      console.error('Status filter API error:', response.status, responseText);

      let errorMessage = 'Failed to load data by status.';
      try {
        const errorData = JSON.parse(responseText);
        errorMessage = errorData.message || errorData.error || errorMessage;
      } catch (e) {
        errorMessage = responseText || errorMessage;
      }

      Alert.alert('Load Failed', `Status: ${response.status}\n${errorMessage}`);
      setSubmittedData([]);
    }
  } catch (error) {
    console.error('Error in loadDataByStatus:', error);
    Alert.alert('Network Error', `Failed to connect to server: ${error.message}`);
    setSubmittedData([]);
  } finally {
    setIsLoadingData(false);
  }
};

const handleStatusFilterSubmit = () => {
  console.log('Filtering by status:', selectedStatus);
  loadDataByStatus(selectedStatus);
};

// One refresh function for every Refresh button
const refreshData = () => {
  if (userRole === 'admin') {
    loadDataByStatus(selectedStatus);
  } else if (activeMainTab === 'APPOINTMENT') {
    loadAppointments();
  } else {
    loadSubmittedData();
  }
};

const renderAdminStatusFilter = () => {
  const statusOptions = getStatusOptions();

  return (
    <View style={styles.adminFilterContainer}>
      <Text style={styles.filterLabel}>Filter by Status:</Text>

      <View style={styles.dropdownContainer}>
        <TouchableOpacity
          style={styles.dropdownButton}
          onPress={() => setIsStatusDropdownOpen(!isStatusDropdownOpen)}
        >
          <Text style={styles.dropdownButtonText}>{selectedStatus}</Text>
          <Text style={styles.dropdownArrow}>{isStatusDropdownOpen ? '▲' : '▼'}</Text>
        </TouchableOpacity>

        {isStatusDropdownOpen && (
          <View style={styles.dropdownOptions}>
            {statusOptions.map((option, index) => (
              <TouchableOpacity
                key={option.value}
                style={[
                  styles.dropdownOption,
                  selectedStatus === option.value && styles.selectedOption,
                  index === statusOptions.length - 1 && styles.lastOption,
                ]}
                onPress={() => {
                  setSelectedStatus(option.value);
                  setIsStatusDropdownOpen(false);
                }}
              >
                <Text
                  style={[
                    styles.dropdownOptionText,
                    selectedStatus === option.value && styles.selectedOptionText,
                  ]}
                >
                  {option.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </View>

      <TouchableOpacity
        style={styles.filterSubmitButton}
        onPress={handleStatusFilterSubmit}
        disabled={isLoadingData}
      >
        {isLoadingData ? (
          <View style={styles.loadingButtonContent}>
            <ActivityIndicator size="small" color="#fff" />
            <Text style={styles.filterSubmitButtonText}>Loading...</Text>
          </View>
        ) : (
          <Text style={styles.filterSubmitButtonText}>Submit</Text>
        )}
      </TouchableOpacity>
    </View>
  );
};
  // FIXED: Added getDeviceIP function
  const getDeviceIP = async () => {
  try {
    return await DeviceService.getDeviceIP();
  } catch (error) {
    console.error('Error getting device IP:', error);
    return "192.168.1.100"; // Fallback IP
  }
};

  const handleSubmit = async () => {
    if (!activeMainTab) return;
    
    // FIXED: Refresh user info before validation
    await getUserInfo();
    
    // FIXED: Enhanced user info validation with detailed logging
    console.log('Current userInfo before submit:', userInfo);
    
    if (!userInfo.leaderMobile || !userInfo.userEmail) {
      console.error('User info validation failed:', {
        leaderMobile: userInfo.leaderMobile,
        userEmail: userInfo.userEmail,
        hasLeaderMobile: !!userInfo.leaderMobile,
        hasUserEmail: !!userInfo.userEmail
      });
      
      Alert.alert(
        'User Information Missing', 
        'Unable to get your account information. Please logout and login again to continue.',
        [
          {
            text: 'Go to Login',
            onPress: () => navigation.navigate('Login')
          },
          {
            text: 'Try Again',
            onPress: async () => {
              await getUserInfo();
              console.log('Refreshed userInfo:', userInfo);
            }
          }
        ]
      );
      return;
    }
    
    if (!validateForm()) {
      return;
    }
    
    const currentFormData = getCurrentFormData();
    setIsSubmitting(true);
    
    try {
      const currentDeviceIP = await getDeviceIP();
      
      if (['APPEAL', 'GRIEVANCE', 'COMPLAINTS'].includes(activeMainTab)) {
        let requestTypeValue;
switch (activeMainTab) {
  case 'APPEAL':
    requestTypeValue = 'appeal';
    break;
  case 'GRIEVANCE':
    requestTypeValue = 'grievance';
    break;
  case 'COMPLAINTS':
    requestTypeValue = 'complaint';   // ✅ singular
    break;
  default:
    requestTypeValue = activeMainTab.toLowerCase();
}

        const grievanceData = {
          leader_regd_mobile_no: userInfo.leaderMobile,
          user_email_id: userInfo.userEmail,
          request_type: requestTypeValue,
          applicant_mobile: currentFormData.mobile,
          applicant_name: currentFormData.name,
          fh_name: currentFormData.fatherHusbandName,
          address: currentFormData.address,
          pincode: currentFormData.pincode,
          district: currentFormData.district,
          state: currentFormData.state,
          description: currentFormData.purpose,
          device_ip_number: currentDeviceIP
        };

        console.log('Submitting grievance data:', grievanceData);

        const result = await submitGrievance(grievanceData);
        
        console.log('Full API response:', result);
        
        if (result.success) {
        const regnNo = result.regn_no || result.data?.regn_no || 'N/A';
          
          // Clear form data after successful submission
          setFormDataByTab(prev => ({
            ...prev,
            [activeMainTab]: {
              mobile: '',
              name: '',
              fatherHusbandName: '',
              address: '',
              pincode: '',
              district: '',
              state: '',
              purpose: '',
              requestedDate: '',
              declarationAccepted: false,
            }
          }));

          // Reset pincode verification states
          setPincodeVerificationStates(prev => ({
            ...prev,
            [activeMainTab]: 'input'
          }));
          
          setPincodeVerifiedStates(prev => ({
            ...prev,
            [activeMainTab]: false
          }));

        const successMessage = `Your ${requestTypeValue} has been registered successfully with Registration No: ${regnNo}`;


Alert.alert(
  'Success', 
  successMessage,
  [
    {
      text: 'View Submitted',
      onPress: () => setActiveSubTab('PREVIEW')
    },
    {
      text: 'OK',
      style: 'default'
    }
  ]
);
        } else {
          console.error('Submission failed:', result);
          
          let errorMessage = 'Failed to submit request. Please try again.';
          
          if (result.status === 400) {
            errorMessage = result.message || 'Invalid data provided. Please check your input.';
          } else if (result.status === 401) {
            errorMessage = 'Session expired. Please login again.';
          } else if (result.status === 403) {
            errorMessage = 'Access denied. Please check your permissions.';
          } else if (result.status === 404) {
            errorMessage = 'Service not found. Please contact support.';
          } else if (result.status === 422) {
            errorMessage = result.message || 'Data validation failed. Please check your input.';
          } else if (result.status === 500) {
            errorMessage = 'Server error. Please try again later or contact support.';
            console.error('500 Error Details:', {
              status: result.status,
              message: result.message,
              error: result.error,
              data: grievanceData
            });
          } else if (result.status === 503) {
            errorMessage = 'Service temporarily unavailable. Please try again later.';
          } else if (result.message) {
            errorMessage = result.message;
          }

          Alert.alert('Error', errorMessage, [{ text: 'OK' }]);
        }
      } else if (activeMainTab === 'APPOINTMENT') {
        const appointmentData = {
          leader_regd_mobile_no: userInfo.leaderMobile,
          user_email_id: userInfo.userEmail,
          applicant_mobile: currentFormData.mobile,
          applicant_name: currentFormData.name,
          fh_name: currentFormData.fatherHusbandName,
          address: currentFormData.address,
          pincode: currentFormData.pincode,
          district: currentFormData.district,
          state: currentFormData.state,
          req_meeting_date: currentFormData.requestedDate,
          meeting_purpose: currentFormData.purpose,
          device_ip_number: currentDeviceIP
        };

        console.log('Submitting appointment data:', appointmentData);

        const result = await submitAppointment(appointmentData);
        console.log('Appointment API response:', result);
        
        if (result.success) {
         const regnNo = result.data?.regn_no || 'N/A';
          
          // Clear form data after successful submission
          setFormDataByTab(prev => ({
            ...prev,
            [activeMainTab]: {
              mobile: '',
              name: '',
              fatherHusbandName: '',
              address: '',
              pincode: '',
              district: '',
              state: '',
              purpose: '',
              requestedDate: '',
              declarationAccepted: false,
            }
          }));

          // Reset pincode verification states
          setPincodeVerificationStates(prev => ({
            ...prev,
            [activeMainTab]: 'input'
          }));
          
          setPincodeVerifiedStates(prev => ({
            ...prev,
            [activeMainTab]: false
          }));

          Alert.alert(
            'Success', 
            `Your appointment has been submitted successfully! Registration No: ${regnNo}`,
            [
              {
                text: 'View Appointments',
                onPress: () => setActiveSubTab('PREVIEW')
              },
              {
                text: 'OK',
                style: 'default'
              }
            ]
          );
        } else {
          console.error('Appointment submission failed:', result);
          
          let errorMessage = 'Failed to submit appointment. Please try again.';
          
          if (result.status === 400) {
            errorMessage = result.message || 'Invalid data provided. Please check your input.';
          } else if (result.status === 401) {
            errorMessage = 'Session expired. Please login again.';
          } else if (result.status === 403) {
            errorMessage = 'Access denied. Please check your permissions.';
          } else if (result.status === 404) {
            errorMessage = 'Service not found. Please contact support.';
          } else if (result.status === 422) {
            errorMessage = result.message || 'Data validation failed. Please check your input.';
          } else if (result.status === 500) {
            errorMessage = 'Server error. Please try again later or contact support.';
            console.error('500 Error Details:', {
              status: result.status,
              message: result.message,
              error: result.error,
              data: appointmentData
            });
          } else if (result.status === 503) {
            errorMessage = 'Service temporarily unavailable. Please try again later.';
          } else if (result.message) {
            errorMessage = result.message;
          }
          
          Alert.alert('Error', errorMessage);
        }
      }
    } catch (error) {
      console.error('Error in handleSubmit:', error);
      
      console.error('Error details:', {
        message: error.message,
        stack: error.stack,
        activeMainTab,
        formData: currentFormData,
        userInfo
      });
      
      Alert.alert(
        'Error', 
        'An unexpected error occurred. Please check your internet connection and try again.',
        [{ text: 'OK' }]
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCancel = () => {
    if (!activeMainTab) return;
    
    Alert.alert(
      'Confirm',
      'Are you sure you want to clear all the form data?',
      [
        {
          text: 'Cancel',
          style: 'cancel'
        },
        {
          text: 'Yes, Clear',
          style: 'destructive',
          onPress: () => {
            setFormDataByTab(prev => ({
              ...prev,
              [activeMainTab]: {
                mobile: '',
                name: '',
                fatherHusbandName: '',
                address: '',
                pincode: '',
                district: '',
                state: '',
                purpose: '',
                requestedDate: '',
                declarationAccepted: false,
              }
            }));
            setFocusedField(null);
            
            // FIXED: Reset pincode verification state for current tab only
            setPincodeVerificationStates(prev => ({
              ...prev,
              [activeMainTab]: 'input'
            }));
            
            setPincodeVerifiedStates(prev => ({
              ...prev,
              [activeMainTab]: false
            }));
            
            Alert.alert('Cleared', `${activeMainTab} form has been cleared.`);
          }
        }
      ]
    );
  };

  const handleLoginRedirect = () => {
    navigation.navigate('Login');
  };

  // Render login required message
  const renderLoginRequired = () => {
    const justRegistered = route?.params?.fromRegistration;
    
    return (
      <ScrollView contentContainerStyle={styles.contentArea} showsVerticalScrollIndicator={false}>
        <View style={styles.contentCard}>
          <View style={styles.loginRequiredContainer}>
            {justRegistered && (
              <View style={styles.successBanner}>
                <Text style={styles.successText}>Registration Successful!</Text>
                <Text style={styles.successSubText}>Your account has been created successfully</Text>
              </View>
            )}
            
            <Text style={styles.loginRequiredTitle}>Login Required</Text>
            <Text style={styles.loginRequiredMessage}>
              {justRegistered 
                ? "Great! Your account has been created successfully."
                : "Oops! You are not logged in."
              }
            </Text>
            <Text style={styles.loginRequiredSubMessage}>
              Please login to access {activeMainTab?.toLowerCase()} services and submit requests.
            </Text>
            
            <TouchableOpacity 
              style={styles.loginButton} 
              onPress={handleLoginRedirect}
            >
              <Text style={styles.loginButtonText}>
                {justRegistered ? "Login to Continue" : "Click here to Login"}
              </Text>
            </TouchableOpacity>
            
            {!justRegistered && (
              <View style={styles.registerContainer}>
                <Text style={styles.registerText}>Don't have an account? </Text>
                <TouchableOpacity onPress={() => navigation.navigate('Registration')}>
                  <Text style={styles.registerLink}>Register here</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        </View>
      </ScrollView>
    );
  };

  const renderInputField = (
  field,
  label,
  placeholder,
  keyboardType = 'default',
  multiline = false,
  required = false,
  note = null
) => {
  const currentFormData = getCurrentFormData();
  const isFocused = focusedField === field;
  const hasValue = currentFormData[field] && currentFormData[field].length > 0;
  
  return (
    <View style={styles.inputContainer}>
      <TranslatableText 
        style={[styles.label, required && styles.requiredLabel, { fontSize: fontSize - 1 }]}
        cacheKey={`samvad_label_${field}`}
      >
        {label}
        {required && <Text style={styles.asterisk}> *</Text>}
      </TranslatableText>
        <View style={[
          styles.inputWrapper,
          isFocused && styles.inputWrapperFocused,
          hasValue && styles.inputWrapperFilled
        ]}>
          <TextInput
            style={[
              styles.input,
              multiline && styles.multilineInput,
              isFocused && styles.inputFocused
            ]}
            value={currentFormData[field] || ''}
            onChangeText={(text) => handleChange(field, text)}
            placeholder={placeholder}
            placeholderTextColor="#999"
            keyboardType={keyboardType}
            multiline={multiline}
            textAlignVertical={multiline ? "top" : "center"}
            onFocus={() => setFocusedField(field)}
            onBlur={() => setFocusedField(null)}
            maxLength={field === 'mobile' ? 10 : field === 'pincode' ? 6 : undefined}
          />
        </View>
        {note && (
          <Text style={styles.fieldNote}>
            {note}
          </Text>
        )}
      </View>
    );
  };

  // FIXED: Pincode field now uses tab-specific verification state
  const renderPincodeField = () => {
    const currentFormData = getCurrentFormData();
    const isFocused = focusedField === 'pincode';
    const hasValue = currentFormData.pincode && currentFormData.pincode.length > 0;
    const currentTabVerificationState = pincodeVerificationStates[activeMainTab];
    
    return (
      <View style={styles.inputContainer}>
        <Text style={[styles.label, styles.requiredLabel]}>
          Pincode
          <Text style={styles.asterisk}> *</Text>
        </Text>
        <View style={styles.pincodeContainer}>
          <View style={[
            styles.pincodeInputWrapper,
            isFocused && styles.inputWrapperFocused,
            hasValue && styles.inputWrapperFilled,
            currentTabVerificationState === 'verified' && styles.inputWrapperVerified
          ]}>
            <TextInput
              style={[
                styles.pincodeInput,
                isFocused && styles.inputFocused
              ]}
              value={currentFormData.pincode || ''}
              onChangeText={(text) => handleChange('pincode', text)}
              placeholder="6-digit pincode"
              placeholderTextColor="#999"
              keyboardType="numeric"
              onFocus={() => setFocusedField('pincode')}
              onBlur={() => setFocusedField(null)}
              maxLength={6}
            />
          </View>
          <TouchableOpacity
            style={[
              styles.verifyButton,
              currentTabVerificationState === 'loading' && styles.verifyButtonLoading,
              currentTabVerificationState === 'verified' && styles.verifyButtonVerified,
              currentTabVerificationState === 'error' && styles.verifyButtonError
            ]}
            onPress={handlePincodeVerification}
            disabled={currentTabVerificationState === 'loading' || currentFormData.pincode?.length !== 6}
          >
            {currentTabVerificationState === 'loading' ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : currentTabVerificationState === 'verified' ? (
              <Text style={styles.verifyButtonText}>✓ Verified</Text>
            ) : (
              <Text style={styles.verifyButtonText}>Verify</Text>
            )}
          </TouchableOpacity>
        </View>
        {currentTabVerificationState === 'error' && (
          <Text style={styles.errorText}>Please enter a valid pincode</Text>
        )}
      </View>
    );
  };

  const renderCheckbox = () => {
    const currentFormData = getCurrentFormData();
    const isChecked = currentFormData.declarationAccepted;

    return (
      <View style={styles.declarationContainer}>
        <View style={styles.checkboxContainer}>
          <TouchableOpacity
            onPress={() => handleChange('declarationAccepted', !isChecked)}
            activeOpacity={0.7}
          >
            <View style={[styles.checkbox, isChecked && styles.checkboxChecked]}>
              {isChecked && <Text style={styles.checkmark}>✓</Text>}
            </View>
          </TouchableOpacity>

          <TouchableOpacity 
            style={styles.declarationTextContainer}
            onPress={() => handleChange('declarationAccepted', !isChecked)}
            activeOpacity={0.7}
          >
            <Text style={styles.declarationText}>
              I hereby declare that the information provided above is true to the best of my knowledge and I'm aware that if any part of information submitted is found to be false, my application will be rejected.
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

// Enhanced renderSubmittedDataList function with clean UI
const renderSubmittedDataList = () => {
  return (
    <View style={styles.dataContainer}>
      {/* Add admin filter at the top if user is admin */}
      {userRole === 'admin' && renderAdminStatusFilter()}
      
      {isLoadingData ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#FF6B35" />
          <Text style={styles.loadingText}>Loading {getRequestType().toLowerCase()}s...</Text>
        </View>
      ) : submittedData.length === 0 ? (
        <View style={styles.emptyContainer}>
          <Text style={styles.emptyText}>No {getRequestType().toLowerCase()} found</Text>
          <Text style={styles.emptySubText}>
            {userRole === 'admin' 
              ? `No ${getRequestType().toLowerCase()}s found with status: ${selectedStatus}`
              : `Submit a new ${getRequestType().toLowerCase()} to see it here`
            }
          </Text>
          {userRole !== 'admin' && (
            <TouchableOpacity 
              style={styles.addNewButton}
              onPress={() => setActiveSubTab('ADD')}
            >
              <Text style={styles.addNewButtonText}>
                Add New {getRequestType()}
              </Text>
            </TouchableOpacity>
          )}
        </View>
      ) : (
        <>
          <View style={styles.previewHeader}>
            <Text style={styles.previewTitle}>{activeMainTab} RECORDS</Text>
            <Text style={styles.dataCount}>
              ({submittedData.length} Items{userRole === 'admin' ? ` - ${selectedStatus}` : ''})
            </Text>
          </View>
          
          <ScrollView 
            style={styles.cardsContainer}
            showsVerticalScrollIndicator={false}
            nestedScrollEnabled={true}
          >
            {submittedData.map((item, index) => {
              const regnNo = item.regn_no || item.registration_number || item.id || `${activeMainTab}${String(index + 1).padStart(4, '0')}`;
              const applicantName = item.applicant_name || item.name || 'N/A';
              const description = item.description || item.meeting_purpose || item.purpose || 'No description available';
              const requestDate = item.created_at || item.requested_date || item.req_meeting_date || new Date().toISOString();
              const status = item.status || 'pending';
              const mobile = item.applicant_mobile || item.mobile || 'N/A';
              
              const formatDate = (dateString) => {
                try {
                  const date = new Date(dateString);
                  const options = { 
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric'
                  };
                  return date.toLocaleDateString('en-US', options);
                } catch (error) {
                  return new Date().toLocaleDateString('en-US', { 
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric'
                  });
                }
              };

              const formattedDate = formatDate(requestDate);
              
              return (
                <View key={`${regnNo}-${index}`} style={styles.enhancedDataCard}>
                  <View style={styles.cardHeader}>
                   <View style={styles.regnContainer}>
  <TranslatableText 
    style={[styles.regnLabel, { fontSize: fontSize - 3 }]}
    cacheKey="samvad_regn_label"
  >
    REG NO
  </TranslatableText>
  <Text style={styles.regnNumber}>{regnNo}</Text>
</View>
                    <View style={styles.statusContainer}>
                      <Text style={[
                        styles.statusBadge,
                        status.toLowerCase() === 'approved' || status.toLowerCase() === 'completed' 
                          ? styles.statusApproved
                          : status.toLowerCase() === 'rejected' 
                            ? styles.statusRejected 
                            : styles.statusPending
                      ]}>
                        {status.toUpperCase()}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.cardDivider} />

                  <View style={styles.cardContent}>
                   <View style={styles.applicantSection}>
  <TranslatableText 
    style={[styles.sectionLabel, { fontSize: fontSize - 3 }]}
    cacheKey="samvad_applicant"
  >
    APPLICANT
  </TranslatableText>
  <Text style={styles.applicantName}>{applicantName}</Text>
  <Text style={styles.applicantMobile}>{mobile}</Text>
</View>

                    <View style={styles.descriptionSection}>
                      <Text style={styles.sectionLabel}>
                        {activeMainTab === 'APPOINTMENT' ? 'MEETING PURPOSE' : 'DESCRIPTION'}
                      </Text>
                      <Text style={styles.descriptionText} numberOfLines={3}>
                        {description}
                      </Text>
                    </View>

                    {activeMainTab === 'APPOINTMENT' && item.req_meeting_date && (
                      <View style={styles.meetingDateSection}>
                        <Text style={styles.sectionLabel}>REQUESTED DATE</Text>
                        <Text style={styles.meetingDate}>{item.req_meeting_date}</Text>
                      </View>
                    )}

                    <View style={styles.cardFooter}>
                      <View style={styles.dateSection}>
                        <Text style={styles.dateLabel}>SUBMITTED</Text>
                        <Text style={styles.dateText}>{formattedDate}</Text>
                      </View>
                      
                      <TouchableOpacity 
                        style={styles.viewDetailsButton}
                        onPress={() => showItemDetails(item)}
                      >
                        <Text style={styles.viewDetailsText}>VIEW DETAILS</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                </View>
              );
            })}
          </ScrollView>
        </>
      )}
    </View>
  );
};
// New function to render LIST view
const renderListView = () => {
  const filter = userRole === 'admin' ? renderAdminStatusFilter() : null;

  if (isLoadingData) {
    return (
      <View style={styles.dataContainer}>
        {filter}
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#FF6B35" />
          <Text style={styles.loadingText}>Loading {getRequestType().toLowerCase()}s...</Text>
        </View>
      </View>
    );
  }

  if (submittedData.length === 0) {
    return (
      <View style={styles.dataContainer}>
        {filter}
        <View style={styles.emptyContainer}>
          <Text style={styles.emptyText}>No {getRequestType().toLowerCase()} found</Text>
          <Text style={styles.emptySubText}>
            {userRole === 'admin'
              ? `No ${getRequestType().toLowerCase()}s found with status: ${selectedStatus}`
              : 'No submissions available for this category'}
          </Text>
          <TouchableOpacity style={styles.addNewButton} onPress={refreshData}>
            <Text style={styles.addNewButtonText}>Refresh Data</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.dataContainer}>
      {filter}
      <View style={styles.previewHeader}>
        <Text style={styles.previewTitle}>{activeMainTab} LIST</Text>
        <Text style={styles.dataCount}>
          ({submittedData.length} Total{userRole === 'admin' ? ` - ${selectedStatus}` : ''})
        </Text>
      </View>

      <ScrollView
        style={styles.cardsContainer}
        showsVerticalScrollIndicator={false}
        nestedScrollEnabled={true}
      >
        {submittedData.map((item, index) => {
          const regnNo =
            item.regn_no ||
            item.registration_number ||
            item.id ||
            `${activeMainTab}${String(index + 1).padStart(4, '0')}`;
          const applicantName = item.applicant_name || item.name || 'N/A';
          const status = item.status || 'pending';
          const mobile = item.applicant_mobile || item.mobile || 'N/A';

          return (
            <TouchableOpacity
              key={`list-${regnNo}-${index}`}
              style={styles.listItemCard}
              onPress={() => showItemDetails(item)}
            >
              <View style={styles.listItemHeader}>
                <Text style={styles.listRegnNo}>{regnNo}</Text>
                <Text
                  style={[
                    styles.listStatus,
                    status.toLowerCase() === 'approved' || status.toLowerCase() === 'completed'
                      ? styles.statusApproved
                      : status.toLowerCase() === 'rejected'
                        ? styles.statusRejected
                        : styles.statusPending,
                  ]}
                >
                  {status.toUpperCase()}
                </Text>
              </View>
              <Text style={styles.listApplicantName}>{applicantName}</Text>
              <Text style={styles.listMobile}>{mobile}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
};
// Add this function after renderSubmittedDataList
// Updated showItemDetails function in SamvadScreen.js
// Replace the existing function with this updated version

// Replace the existing showItemDetails function in your SamvadScreen with this:

const showItemDetails = (item) => {
  try {
    const regnNo = item.regn_no || item.registration_number || item.id || 'N/A';
    
    // Determine the request type based on current activeMainTab
    let requestType = activeMainTab;
    if (activeMainTab === 'APPEAL') {
      requestType = 'Appeal';
    } else if (activeMainTab === 'GRIEVANCE') {
      requestType = 'Grievance';  
    } else if (activeMainTab === 'COMPLAINT') {
      requestType = 'Complaint';
    } else if (activeMainTab === 'APPOINTMENT') {
      requestType = 'APPOINTMENT';
    }
    
    const navigationParams = {
      regnNo,
      requestType, // For API header
      type: activeMainTab, // For determining which endpoint to use
      userEmail: userInfo.userEmail,
      leaderMobile: userInfo.leaderMobile,
    };
    
    console.log('Navigating to details with params:', navigationParams);
    
    // Check if navigation object exists and has navigate method
    if (navigation && typeof navigation.navigate === 'function') {
      navigation.navigate('DetailedFormScreen', navigationParams);
    } else {
      console.error('Navigation object is not available');
      Alert.alert('Error', 'Navigation not available. Please try again.');
    }
    
  } catch (error) {
    console.error('Error in showItemDetails:', error);
    Alert.alert('Error', 'Failed to open details. Please try again.');
  }
};


  // Render welcome content when no main tab is selected
  const renderWelcomeContent = () => (
    <ScrollView
      contentContainerStyle={styles.contentArea}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.contentCard}>
        {showRegistrationSuccess && (
          <View style={styles.successBanner}>
            <Text style={styles.successText}>Welcome! Registration Successful!</Text>
            <Text style={styles.successSubText}>You can now access all Samvad services</Text>
          </View>
        )}
      <TranslatableText style={[styles.welcomeTitle, { fontSize: fontSize + 4 }]}>
  Welcome to Samvad
</TranslatableText>
<TranslatableText style={[styles.welcomeSubtitle, { fontSize: fontSize }]}>
  Connect with your representative through our digital platform
</TranslatableText>
        <View style={styles.categoryContainer}>
          <View style={styles.categoryItem}>
           <TranslatableText 
    style={[styles.categoryName, { fontSize: fontSize }]}
    cacheKey="samvad_appeal"
  >
    APPEAL
  </TranslatableText>
           <TranslatableText 
    style={[styles.categoryDescription, { fontSize: fontSize - 2 }]}
    cacheKey="samvad_appeal_desc"
  >
    Submit an appeal for review and resolution
  </TranslatableText>
          </View>
          
          <View style={styles.categoryItem}>
            <TranslatableText style={styles.categoryName}>APPOINTMENT</TranslatableText>
            <TranslatableText style={styles.categoryDescription}>Schedule a meeting with your representative</TranslatableText>
          </View>
          
          <View style={styles.categoryItem}>
            <TranslatableText style={styles.categoryName}>GRIEVANCE</TranslatableText>
            <TranslatableText style={styles.categoryDescription}>Register your grievance for prompt action</TranslatableText>
          </View>
          
          <View style={styles.categoryItem}>
            <TranslatableText style={styles.categoryName}>COMPLAINTS</TranslatableText>
            <TranslatableText style={styles.categoryDescription}>File a complaint and track its status</TranslatableText>
          </View>
        </View>
      </View>
    </ScrollView>
  );

  return (
    <View style={styles.container}>

      

      
      {/* Main Tabs */}
      <View style={styles.mainTabContainer}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={styles.tabRow}>
            {mainTabs.map(tab => (
              <TouchableOpacity
                key={tab}
                onPress={() => handleMainTabClick(tab)}
                style={[
                  styles.mainTabButton,
                  activeMainTab === tab && styles.activeMainTabButton,
                ]}
              >
               <TranslatableText
  style={[
    styles.mainTabText,
    activeMainTab === tab && styles.activeMainTabText,
  ]}
  cacheKey={`samvad_tab_${tab.toLowerCase()}`}
>
  {tab}
</TranslatableText>
                {activeMainTab === tab && <View style={styles.underline} />}
              </TouchableOpacity>
            ))}
          </View>
        </ScrollView>
      </View>

      {/* Sub Tabs - Only show when a main tab is selected */}
      {activeMainTab && (
        <View style={styles.subTabContainer}>
          <View style={styles.tabRow}>
            {subTabs.map(tab => (
              <TouchableOpacity
                key={tab}
                onPress={() => handleSubTabClick(tab)}
                style={[
                  styles.subTabButton,
                  activeSubTab === tab && styles.activeSubTabButton,
                ]}
              >
               <TranslatableText
  style={[
    styles.subTabText,
    activeSubTab === tab && styles.activeSubTabText,
  ]}
  cacheKey={`samvad_subtab_${tab.toLowerCase()}`}
>
  {tab}
</TranslatableText>
                {activeSubTab === tab && <View style={styles.subUnderline} />}
              </TouchableOpacity>
            ))}
          </View>
        </View>
      )}

      {isTranslating && (
  <View style={styles.translationLoadingBar}>
    <ActivityIndicator size="small" color="#e16e2b" />
    <Text style={styles.translationLoadingText}>Translating...</Text>
  </View>
)}

      {/* Content Area */}
     {!activeMainTab ? (
  renderWelcomeContent()
) : !isUserLoggedIn && activeSubTab === 'ADD' ? (
  renderLoginRequired()
) : activeSubTab === 'ADD' && userRole !== 'admin' ? (
  // Only show ADD form for non-admin users
  <ScrollView 
    contentContainerStyle={styles.contentArea} 
    keyboardShouldPersistTaps="handled"
    showsVerticalScrollIndicator={false}
  >
          <View style={styles.contentCard}>
            <Text style={styles.contentText}>{getFormHeader()}</Text>

            {renderInputField(
              'mobile',
              "Applicant's Mobile No.",
              'Enter 10-digit mobile number',
              'phone-pad',
              false,
              true
            )}

            {activeMainTab === 'APPOINTMENT' && renderInputField(
              'requestedDate',
              'Requested Date of Meeting',
              'DD/MM/YYYY',
              'default',
              false,
              true,
              '*Actual Date of Meeting may differ based on availability of Hon\'ble MP'
            )}

            {renderInputField(
              'purpose',
              getPurposeLabel(),
              'Please describe your purpose in detail...',
              'default',
              true,
              true
            )}

            {renderInputField(
              'name',
              "Applicant's Name",
              'Enter your full name',
              'default',
              false,
              true
            )}

            {renderInputField(
              'fatherHusbandName',
              "Father/Husband's Name",
              'Enter father/husband full name',
              'default',
              false,
              true
            )}

            {renderInputField(
              'address',
              'Address',
              'Enter your complete address',
              'default',
              true,
              true
            )}

            {/* Use pincode field with verification */}
            {renderPincodeField()}

            {renderInputField(
              'district',
              'District',
              'District will be auto-filled after pincode verification',
              'default',
              false,
              true
            )}

            {renderInputField(
              'state',
              'State',
              'State will be auto-filled after pincode verification',
              'default',
              false,
              true
            )}

            {renderCheckbox()}

            <View style={styles.buttonContainer}>
             <TouchableOpacity 
  style={styles.cancelButton} 
  onPress={handleCancel}
>
  <TranslatableText 
    style={[styles.buttonText, { fontSize: fontSize }]}
    cacheKey="samvad_cancel"
  >
    Cancel
  </TranslatableText>
</TouchableOpacity>

<TouchableOpacity 
  style={[styles.submitButton, isSubmitting && styles.disabledButton]} 
  onPress={handleSubmit}
  disabled={isSubmitting}
>
  {isSubmitting ? (
    <View style={styles.loadingButtonContent}>
      <ActivityIndicator size="small" color="#fff" />
      <TranslatableText 
        style={[styles.buttonText, { fontSize: fontSize }]}
        cacheKey="samvad_submitting"
      >
        Submitting...
      </TranslatableText>
    </View>
  ) : (
    <TranslatableText 
      style={[styles.buttonText, { fontSize: fontSize }]}
      cacheKey="samvad_submit"
    >
      Submit
    </TranslatableText>
  )}
</TouchableOpacity>
            </View>
          </View>
        </ScrollView>
    ) : activeSubTab === 'PREVIEW' ? (
  <ScrollView 
    contentContainerStyle={styles.contentArea}
    showsVerticalScrollIndicator={false}
  >
    <View style={styles.contentCard}>
      <Text style={styles.contentText}>Preview - {getFormHeader()}</Text>
      {renderSubmittedDataList()}
      <View style={styles.buttonContainer}>
        <TouchableOpacity 
          style={styles.cancelButton} 
          onPress={() => setActiveSubTab(userRole === 'admin' ? 'LIST' : 'ADD')}
        >
          <Text style={styles.buttonText}>
            {userRole === 'admin' ? 'Back to List' : `New ${getRequestType()}`}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity 
          style={styles.submitButton} 
          onPress={() => {
            if (activeMainTab === 'APPOINTMENT') {
              loadAppointments();
            } else {
              loadSubmittedData();
            }
          }}
        >
          <Text style={styles.buttonText}>Refresh</Text>
        </TouchableOpacity>
      </View>
    </View>
  </ScrollView>
) : activeSubTab === 'LIST' ? (
  <ScrollView 
    contentContainerStyle={styles.contentArea}
    showsVerticalScrollIndicator={false}
  >
    <View style={styles.contentCard}>
      <Text style={styles.contentText}>List - {getFormHeader()}</Text>
      {renderListView()}
      <View style={styles.buttonContainer}>
        <TouchableOpacity 
          style={styles.submitButton} 
          onPress={() => {
            if (activeMainTab === 'APPOINTMENT') {
              loadAppointments();
            } else {
              loadSubmittedData();
            }
          }}
        >
          <Text style={styles.buttonText}>Refresh</Text>
        </TouchableOpacity>
      </View>
    </View>
  </ScrollView>
) : null}
      
    </View>
  );
};



export default SamvadScreen;
import React, { useState, useEffect } from 'react';
import {
  View, Text, TextInput, StyleSheet, ScrollView,
  TouchableOpacity, Alert, ActivityIndicator,
  KeyboardAvoidingView, Platform
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import EncryptedStorage from 'react-native-encrypted-storage';
import ConfigService from '../services/ConfigService';

// Simple Dropdown Component - No Modal needed to avoid conflicts
const CustomPicker = ({ selectedValue, onValueChange, options, style }) => {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <View style={style}>
      <TouchableOpacity
        style={styles.pickerButton}
        onPress={() => setIsOpen(!isOpen)}
      >
        <Text style={styles.pickerButtonText}>{selectedValue}</Text>
        <Text style={[styles.pickerArrow, isOpen && styles.pickerArrowOpen]}>▼</Text>
      </TouchableOpacity>

      {isOpen && (
        // FIX: dropdownContainer now clips its content (overflow: 'hidden')
        // and the options are rendered inside a ScrollView with a matching
        // maxHeight, so when the list of options is taller than the
        // container (e.g. 5 statuses), it scrolls internally instead of the
        // last item ("Rejected") spilling out below the rounded border.
        <View style={styles.dropdownContainer}>
          <ScrollView
            style={styles.dropdownScroll}
            nestedScrollEnabled={true}
            showsVerticalScrollIndicator={true}
            keyboardShouldPersistTaps="handled"
          >
            {options.map((option, index) => (
              <TouchableOpacity
                key={`${option}-${index}`}
                style={[
                  styles.dropdownOption,
                  index === options.length - 1 && styles.dropdownOptionLast,
                ]}
                onPress={() => {
                  onValueChange(option);
                  setIsOpen(false);
                }}
              >
                <Text style={[
                  styles.dropdownOptionText,
                  selectedValue === option && styles.selectedDropdownText
                ]}>
                  {option}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      )}
    </View>
  );
};

// Reuse your auth header function
const getAuthHeaders = async (requestType = null) => {
  try {
    const accessToken = await AsyncStorage.getItem('userAccessToken') ||
                        await AsyncStorage.getItem('jwt_token') ||
                        await EncryptedStorage.getItem('ACCESS_TOKEN');
    const appKey = await EncryptedStorage.getItem('APP_KEY');

    if (!accessToken) throw new Error('Access token not found');
    if (!appKey) throw new Error('App key not found');

    const headers = {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      'Authorization': `Bearer ${accessToken}`,
      'x-app-key': appKey,
    };

    if (requestType) {
      headers['x-request-type'] = requestType;
    }

    return headers;
  } catch (error) {
    throw error;
  }
};

const DetailedFormScreen = ({ route, navigation }) => {
  const { regnNo, userEmail, leaderMobile, requestType, type } = route.params;

  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [data, setData] = useState(null);
  const [userRole, setUserRole] = useState('user'); // Add user role state

  const [requestStatus, setRequestStatus] = useState('Open');
  const [reviewComments, setReviewComments] = useState('');
  const [updatedBy, setUpdatedBy] = useState('');

  // Default status options as fallback - ensure it's always an array
  const defaultStatusOptions = ['Open', 'In Progress', 'Resolved', 'Cancelled', 'Rejected'];
  const [availableStatuses, setAvailableStatuses] = useState(defaultStatusOptions);

  // Add function to check user role
  const checkUserRole = async () => {
    try {
      const role = await EncryptedStorage.getItem('USER_ROLE') || 'user';
      setUserRole(role);
      console.log('DetailedFormScreen - Current user role:', role);
      return role;
    } catch (error) {
      console.error('Error checking user role:', error);
      setUserRole('user');
      return 'user';
    }
  };

  useEffect(() => {
    const fetchDetails = async () => {
      try {
        setLoading(true);

        // Check user role first
        await checkUserRole();

        const currentRequestType = requestType || type || 'Grievance';

        console.log('Fetching details for:', {
          regnNo,
          userEmail,
          leaderMobile,
          requestType: currentRequestType
        });

        const headers = await getAuthHeaders(currentRequestType);
        const baseUrl = await ConfigService.getBaseUrl();

        // FIXED: Use the correct endpoint structure from Postman
        let apiEndpoint;
        if (currentRequestType === 'APPOINTMENT') {
          apiEndpoint = '/api/appointments/search';
        } else {
          // For Appeal, Grievance, Complaints - all use grievances endpoint
          apiEndpoint = '/api/grievances/search';
        }

        // FIXED: Use the exact query parameter format from Postman
        const encodedMobile = encodeURIComponent(leaderMobile);
        const encodedEmail = encodeURIComponent(userEmail);
        const encodedRegnNo = encodeURIComponent(regnNo);

        const url = `${baseUrl}${apiEndpoint}?leader_regd_mobile_no=${encodedMobile}&user_email_id=${encodedEmail}&regn_no=${encodedRegnNo}`;

        console.log('API Call URL:', url);
        console.log('Headers:', headers);

        const response = await fetch(url, {
          method: 'GET',
          headers
        });

        console.log('Response Status:', response.status);

        if (!response.ok) {
          const errorText = await response.text();
          console.error('API Error Response:', errorText);
          throw new Error(`Failed to fetch details: ${response.status} - ${errorText}`);
        }

        const responseData = await response.json();
        console.log('API Response Data:', responseData);

        let itemData = null;

        // Handle different possible response structures
        if (Array.isArray(responseData)) {
          // If response is directly an array
          itemData = responseData.find(item =>
            (item.regn_no && item.regn_no === regnNo) ||
            (item.registration_number && item.registration_number === regnNo) ||
            (item.id && item.id.toString() === regnNo)
          );

          // If not found by regn_no, try with the first item if there's only one
          if (!itemData && responseData.length === 1) {
            itemData = responseData[0];
          }
        } else if (responseData.data && Array.isArray(responseData.data)) {
          // If response has data array
          itemData = responseData.data.find(item =>
            (item.regn_no && item.regn_no === regnNo) ||
            (item.registration_number && item.registration_number === regnNo) ||
            (item.id && item.id.toString() === regnNo)
          );

          if (!itemData && responseData.data.length === 1) {
            itemData = responseData.data[0];
          }
        } else if (responseData.regn_no === regnNo || responseData.registration_number === regnNo) {
          // If response is directly the item
          itemData = responseData;
        } else if (responseData.results && Array.isArray(responseData.results)) {
          // If response has results array
          itemData = responseData.results.find(item =>
            (item.regn_no && item.regn_no === regnNo) ||
            (item.registration_number && item.registration_number === regnNo) ||
            (item.id && item.id.toString() === regnNo)
          );

          if (!itemData && responseData.results.length === 1) {
            itemData = responseData.results[0];
          }
        }

        if (itemData) {
          setData(itemData);

          // Set form fields with existing data
          setRequestStatus(itemData.status || 'Open');
          setReviewComments(itemData.action_taken_comments || itemData.review_comments || '');
          setUpdatedBy(itemData.updated_by || '');

          // If API provides available status options, use them
          if (Array.isArray(itemData.available_statuses) && itemData.available_statuses.length > 0) {
            setAvailableStatuses(itemData.available_statuses);
          } else if (Array.isArray(itemData.status_options) && itemData.status_options.length > 0) {
            setAvailableStatuses(itemData.status_options);
          }
          // Otherwise, keep the default status options

          console.log('Item found and set:', itemData);
        } else {
          console.log('No matching item found for regn_no:', regnNo);
          console.log('Available items:', responseData);
          setData(null);
        }

      } catch (err) {
        console.error('Error fetching details:', err);
        Alert.alert(
          'Error',
          `Failed to load details: ${err.message}`,
          [{ text: 'OK', onPress: () => navigation.goBack() }]
        );
      } finally {
        setLoading(false);
      }
    };

    fetchDetails();
  }, [regnNo, userEmail, leaderMobile, requestType, type]);

const handleSave = async () => {
  if (!data) return;

  try {
    setUpdating(true);

    const currentRequestType = requestType || type || 'Grievance';
    const headers = await getAuthHeaders(currentRequestType);
    const baseUrl = await ConfigService.getBaseUrl();

    let apiEndpoint;
    let requestBody;
    let url;

    if (currentRequestType === 'APPOINTMENT') {
      // ✅ APPOINTMENT UPDATE: Send ALL data in request body (as per Postman)
      apiEndpoint = '/api/appointments/';
      url = `${baseUrl}${apiEndpoint}`;

      requestBody = {
        leader_regd_mobile_no: leaderMobile,
        user_email_id: userEmail,
        regn_no: regnNo,
        status: requestStatus,
        action_taken_comments: reviewComments,
        updated_by: updatedBy
      };

      console.log('Appointment Update URL:', url);
      console.log('Appointment Update Body:', JSON.stringify(requestBody, null, 2));

    } else {
      // ✅ GRIEVANCE UPDATE: FIXED - Send ALL data in body, no query params (as per Postman screenshots)
      apiEndpoint = '/api/grievances/';
      url = `${baseUrl}${apiEndpoint}`;

      requestBody = {
        leader_regd_mobile_no: leaderMobile,
        user_email_id: userEmail,
        regn_no: regnNo,
        status: requestStatus,
        action_taken_comments: reviewComments,
        updated_by: updatedBy
      };

      console.log('Grievance Update URL:', url);
      console.log('Grievance Update Body:', JSON.stringify(requestBody, null, 2));
    }

    const response = await fetch(url, {
      method: 'PUT',
      headers,
      body: JSON.stringify(requestBody),
    });

    console.log('Update Response Status:', response.status);

    if (!response.ok) {
      const errorText = await response.text();
      console.error('Update Error Response:', errorText);
      throw new Error(`Update failed: ${response.status} - ${errorText}`);
    }

    const responseData = await response.json();
    console.log('Update Success Response:', responseData);

    Alert.alert('Success', `${currentRequestType} updated successfully`, [
      { text: 'OK', onPress: () => navigation.goBack() },
    ]);
  } catch (error) {
    console.error('Error updating:', error);
    Alert.alert('Error', `Failed to update: ${error.message}`);
  } finally {
    setUpdating(false);
  }
};

// FIXED: Delete functionality updated to match Postman collection
const handleDelete = async () => {
  if (!data) return;

  const currentRequestType = requestType || type || 'Grievance';

  // Show confirmation dialog
  Alert.alert(
    'Confirm Delete',
    `Are you sure you want to delete this ${currentRequestType.toLowerCase()}? This action cannot be undone.`,
    [
      {
        text: 'Cancel',
        style: 'cancel'
      },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            setDeleting(true);

            const headers = await getAuthHeaders(currentRequestType);
            const baseUrl = await ConfigService.getBaseUrl();

            let url;

            if (currentRequestType === 'APPOINTMENT') {
              // ✅ APPOINTMENT DELETE: Uses query params (as per Postman)
              const encodedMobile = encodeURIComponent(leaderMobile);
              const encodedEmail = encodeURIComponent(userEmail);
              const encodedRegnNo = encodeURIComponent(regnNo);

              url = `${baseUrl}/api/appointments/?leader_regd_mobile_no=${encodedMobile}&user_email_id=${encodedEmail}&regn_no=${encodedRegnNo}`;

              console.log('Appointment Delete URL:', url);

            } else {
              // ✅ GRIEVANCE DELETE: FIXED - Uses query params (as per Postman screenshot)
              const encodedMobile = encodeURIComponent(leaderMobile);
              const encodedEmail = encodeURIComponent(userEmail);
              const encodedRegnNo = encodeURIComponent(regnNo);

              url = `${baseUrl}/api/grievances/?leader_regd_mobile_no=${encodedMobile}&user_email_id=${encodedEmail}&regn_no=${encodedRegnNo}`;

              console.log('Grievance Delete URL:', url);
            }

            const response = await fetch(url, {
              method: 'DELETE',
              headers,
              // No body needed for deletes based on Postman collection
            });

            console.log('Delete Response Status:', response.status);

            if (!response.ok) {
              const errorText = await response.text();
              console.error('Delete Error Response:', errorText);
              throw new Error(`Delete failed: ${response.status} - ${errorText}`);
            }

            const responseData = await response.json();
            console.log('Delete Success Response:', responseData);

            Alert.alert('Success', `${currentRequestType} deleted successfully`, [
              { text: 'OK', onPress: () => navigation.goBack() },
            ]);

          } catch (error) {
            console.error('Error deleting:', error);
            Alert.alert('Error', `Failed to delete: ${error.message}`);
          } finally {
            setDeleting(false);
          }
        }
      }
    ]
  );
};

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color="#FF6B35" />
        <Text style={styles.loadingText}>Loading details...</Text>
      </View>
    );
  }

  if (!data) {
    return (
      <View style={styles.centered}>
        <Text style={styles.noDataTitle}>No Data Found</Text>
        <Text style={styles.noDataText}>
          No data available for registration number: {regnNo}
        </Text>
        <Text style={styles.noDataSubText}>
          The item might have been deleted or the registration number is incorrect.
        </Text>
        <TouchableOpacity
          style={styles.goBackButton}
          onPress={() => navigation.goBack()}
        >
          <Text style={styles.goBackText}>Go Back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    // FIX: KeyboardAvoidingView pushes the screen content up when the
    // keyboard opens (instead of the keyboard just covering the input),
    // and 'padding' vs 'height' is used per-platform since that's what
    // each OS handles best inside a ScrollView.
    <KeyboardAvoidingView
      style={styles.keyboardAvoidingView}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 60 : 0}
    >
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.contentContainer}
        keyboardShouldPersistTaps="handled"
      >
      {/* Header with Delete Icon */}
      <View style={styles.header}>
        <View style={styles.headerContent}>
          <View>
            <Text style={styles.headerTitle}>
              {(requestType || type || 'Item').toUpperCase()} DETAILS
            </Text>
            <Text style={styles.headerSubtitle}>Registration No: {data.regn_no || data.registration_number || data.id || regnNo}</Text>
          </View>

          {/* DELETE ICON - Only show for admin users */}
          {userRole === 'admin' && (
            <TouchableOpacity
              style={[styles.deleteIcon, deleting && styles.disabledButton]}
              onPress={handleDelete}
              disabled={deleting || updating}
            >
              {deleting ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <Text style={styles.deleteIconText}>🗑️</Text>
              )}
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Non-editable fields */}
      <Field label="Registration No." value={data.regn_no || data.registration_number || data.id || regnNo} />
      <Field label="Registration Date" value={data.created_at ? new Date(data.created_at).toLocaleDateString() : 'N/A'} />
      <Field label="Applicant's Mobile No." value={data.applicant_mobile || data.mobile} />
      <Field label="Applicant's Name" value={data.applicant_name || data.name} />
      <Field label="Father/Husband's Name" value={data.fh_name || data.father_husband_name} />
      <Field label="Address" value={data.address} />
      <Field label="Pincode" value={data.pincode} />
      <Field label="District" value={data.district} />
      <Field label="State" value={data.state} />

      {/* Show appropriate description field based on type */}
      {(requestType || type) === 'APPOINTMENT' ? (
        <>
          <Field label="Meeting Purpose" value={data.meeting_purpose || data.purpose} multiline />
          <Field label="Requested Meeting Date" value={data.req_meeting_date || data.requested_date} />
        </>
      ) : (
        <Field label="Description" value={data.description || data.purpose} multiline />
      )}

      {/* Current Status Display */}
      <Field label="Current Status" value={data.status || 'Pending'} />

      {/* Existing Comments Display */}
      {(data.action_taken_comments || data.review_comments) && (
        <Field label="Previous Comments" value={data.action_taken_comments || data.review_comments} multiline />
      )}

      {/* Device IP Display */}
      {data.device_ip_number && (
        <Field label="Device IP" value={data.device_ip_number} />
      )}

      {/* UPDATED: Only show editable fields for admin users */}
      {userRole === 'admin' && (
        <View style={styles.editableSection}>
          <Text style={styles.editableSectionTitle}>Update Status</Text>

          <View style={styles.fieldContainer}>
            <Text style={styles.label}>Request Status</Text>
            <CustomPicker
              selectedValue={requestStatus}
              onValueChange={setRequestStatus}
              options={Array.isArray(availableStatuses) && availableStatuses.length > 0 ? availableStatuses : defaultStatusOptions}
              style={styles.pickerWrapper}
            />
          </View>

          <View style={styles.fieldContainer}>
            <Text style={styles.label}>Review Comments</Text>
            <TextInput
              value={reviewComments}
              onChangeText={setReviewComments}
              multiline
              style={styles.textArea}
              placeholder="Enter review comments"
              textAlignVertical="top"
            />
          </View>

          <View style={styles.fieldContainer}>
            <Text style={styles.label}>Updated By</Text>
            <TextInput
              value={updatedBy}
              onChangeText={setUpdatedBy}
              style={styles.input}
              placeholder="Name of person updating"
            />
          </View>
        </View>
      )}

      {/* Show different buttons based on role */}
      <View style={styles.buttonContainer}>
        <TouchableOpacity
          style={styles.cancelButton}
          onPress={() => navigation.goBack()}
        >
          <Text style={styles.cancelButtonText}>
            {userRole === 'admin' ? 'Cancel' : 'Back'}
          </Text>
        </TouchableOpacity>

        {userRole === 'admin' && (
          <TouchableOpacity
            style={[styles.saveButton, (updating || deleting) && styles.disabledButton]}
            onPress={handleSave}
            disabled={updating || deleting}
          >
            {updating ? (
              <View style={styles.loadingContainer}>
                <ActivityIndicator size="small" color="#fff" />
                <Text style={styles.saveButtonText}>Saving...</Text>
              </View>
            ) : (
              <Text style={styles.saveButtonText}>Save Changes</Text>
            )}
          </TouchableOpacity>
        )}
      </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const Field = ({ label, value, multiline = false }) => (
  <View style={styles.fieldContainer}>
    <Text style={styles.label}>{label}</Text>
    <Text style={[styles.nonEditable, multiline && styles.multilineField]}>
      {value || 'N/A'}
    </Text>
  </View>
);

const styles = StyleSheet.create({
  keyboardAvoidingView: {
    flex: 1,
    backgroundColor: '#fef6f2',
  },
  container: {
    flex: 1,
    backgroundColor: '#fef6f2'
  },
  contentContainer: {
    padding: 20,
    // FIX: extra bottom padding so fields near the end (e.g. "Updated By",
    // Save/Cancel buttons) can still scroll up above the keyboard instead
    // of being stuck behind it once you reach the bottom of the content.
    paddingBottom: 150,
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  loadingText: {
    marginTop: 16,
    fontSize: 16,
    color: '#666',
    textAlign: 'center',
  },
  header: {
    backgroundColor: '#FF6B35',
    padding: 20,
    borderRadius: 15,
    marginBottom: 20,
  },
  headerContent: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#fff',
    marginBottom: 5,
  },
  headerSubtitle: {
    fontSize: 14,
    color: '#fff',
    opacity: 0.9,
  },
  // NEW: Delete Icon Styles
  deleteIcon: {
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    borderRadius: 25,
    width: 50,
    height: 50,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.3)',
  },
  deleteIconText: {
    fontSize: 20,
    color: '#fff',
  },
  noDataTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#e74c3c',
    textAlign: 'center',
    marginBottom: 15,
  },
  noDataText: {
    fontSize: 16,
    color: '#333',
    textAlign: 'center',
    marginBottom: 10,
  },
  noDataSubText: {
    fontSize: 14,
    color: '#666',
    textAlign: 'center',
    marginBottom: 30,
    lineHeight: 20,
  },
  goBackButton: {
    backgroundColor: '#FF6B35',
    paddingHorizontal: 30,
    paddingVertical: 15,
    borderRadius: 25,
  },
  goBackText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  fieldContainer: {
    marginBottom: 15
  },
  label: {
    fontWeight: 'bold',
    fontSize: 15,
    color: '#333',
    marginBottom: 6
  },
  nonEditable: {
    fontSize: 16,
    backgroundColor: '#e7e7e7',
    color: '#555',
    padding: 12,
    borderRadius: 10,
    minHeight: 45,
  },
  multilineField: {
    minHeight: 80,
    textAlignVertical: 'top',
  },
  editableSection: {
    backgroundColor: '#f8f9fa',
    padding: 20,
    borderRadius: 15,
    marginTop: 20,
    marginBottom: 20,
    borderLeftWidth: 5,
    borderLeftColor: '#FF6B35',
  },
  editableSectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#FF6B35',
    marginBottom: 20,
    textAlign: 'center',
  },
  pickerWrapper: {
    borderColor: '#ccc',
    borderWidth: 1,
    borderRadius: 10,
    backgroundColor: '#fff',
  },
  // Custom Picker Styles
  pickerButton: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 15,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: '#ccc',
    borderRadius: 10,
    backgroundColor: '#fff',
  },
  pickerButtonText: {
    fontSize: 16,
    color: '#333',
  },
  pickerArrow: {
    fontSize: 12,
    color: '#666',
    transform: [{ rotate: '0deg' }],
  },
  pickerArrowOpen: {
    transform: [{ rotate: '180deg' }],
  },
  // FIX: clip children so the dropdown's rounded corners are respected and
  // nothing (like the last "Rejected" row) can render outside the box.
  dropdownContainer: {
    borderWidth: 1,
    borderColor: '#ccc',
    borderTopWidth: 0,
    borderBottomLeftRadius: 10,
    borderBottomRightRadius: 10,
    backgroundColor: '#fff',
    maxHeight: 200,
    overflow: 'hidden',
    zIndex: 1000,
  },
  // FIX: the options list now lives in a ScrollView capped at the same
  // maxHeight as the container, so when options overflow 200px they scroll
  // internally instead of spilling out past the border.
  dropdownScroll: {
    maxHeight: 200,
  },
  dropdownOption: {
    paddingVertical: 12,
    paddingHorizontal: 15,
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
  },
  // FIX: last option has no bottom border, so it sits flush with the
  // container's rounded bottom corners instead of appearing to poke out.
  dropdownOptionLast: {
    borderBottomWidth: 0,
  },
  dropdownOptionText: {
    fontSize: 16,
    color: '#333',
  },
  selectedDropdownText: {
    color: '#FF6B35',
    fontWeight: 'bold',
  },
  textArea: {
    borderColor: '#ccc',
    borderWidth: 1,
    borderRadius: 10,
    backgroundColor: '#fff',
    paddingHorizontal: 15,
    paddingVertical: 10,
    fontSize: 16,
    color: '#333',
    minHeight: 80,
    textAlignVertical: 'top',
  },
  input: {
    borderColor: '#ccc',
    borderWidth: 1,
    borderRadius: 10,
    backgroundColor: '#fff',
    paddingHorizontal: 15,
    fontSize: 16,
    color: '#333',
    height: 40,
  },
  buttonContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 15,
    marginTop: 20,
  },
  cancelButton: {
    backgroundColor: '#6c757d',
    paddingVertical: 14,
    borderRadius: 15,
    alignItems: 'center',
    flex: 1,
  },
  saveButton: {
    backgroundColor: '#FF6B35',
    paddingVertical: 14,
    borderRadius: 15,
    alignItems: 'center',
    flex: 1,
  },
  disabledButton: {
    opacity: 0.6
  },
  cancelButtonText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 16,
  },
  saveButtonText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 16,
  },
  loadingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
});

export default DetailedFormScreen;
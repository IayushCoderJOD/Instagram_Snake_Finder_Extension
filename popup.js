document.addEventListener('DOMContentLoaded', function() {
  const fetchBtn = document.getElementById('fetchBtn');
  const status = document.getElementById('status');
  const progressContainer = document.getElementById('progress-container');
  const progress = document.getElementById('progress');
  const progressText = document.getElementById('progress-text');
  const stats = document.getElementById('stats');
  const results = document.getElementById('results');
  const userList = document.getElementById('userList');
  const error = document.getElementById('error');
  const selectAll = document.getElementById('selectAll');
  const selectedCount = document.getElementById('selectedCount');
  const unfollowBtn = document.getElementById('unfollowBtn');
  const unfollowCount = document.getElementById('unfollowCount');
  const confirmModal = document.getElementById('confirmModal');
  const confirmCount = document.getElementById('confirmCount');
  const cancelBtn = document.getElementById('cancelBtn');
  const confirmBtn = document.getElementById('confirmBtn');

  let nonFollowersList = [];
  let unfollowedUsers = new Set();

  // Fetch non-followers
  fetchBtn.addEventListener('click', async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    
    if (!tab.url || !tab.url.includes('instagram.com')) {
      showError('Please navigate to Instagram first!');
      return;
    }

    fetchBtn.disabled = true;
    fetchBtn.textContent = 'Scanning...';
    error.classList.add('hidden');
    results.classList.add('hidden');
    stats.classList.add('hidden');
    progressContainer.classList.remove('hidden');
    status.textContent = 'Starting scan...';
    unfollowedUsers.clear();

    try {
      const response = await chrome.tabs.sendMessage(tab.id, { action: 'fetchData' });
      
      if (response && response.error) {
        showError(response.error);
        return;
      }

      if (response) {
        nonFollowersList = response.nonFollowers;
        displayResults(response);
      } else {
        showError('No response received. Please refresh Instagram and try again.');
      }
    } catch (err) {
      console.error('Error:', err);
      showError('Error: Please refresh Instagram page and try again. Make sure you are logged in.');
    } finally {
      fetchBtn.disabled = false;
      fetchBtn.textContent = 'Find Non-Followers';
      progressContainer.classList.add('hidden');
    }
  });

  // Select All checkbox
  selectAll.addEventListener('change', () => {
    const checkboxes = document.querySelectorAll('.user-checkbox:not(:disabled)');
    checkboxes.forEach(cb => {
      cb.checked = selectAll.checked;
    });
    updateSelectedCount();
  });

  // Unfollow button click - show confirmation
  unfollowBtn.addEventListener('click', () => {
    const selected = getSelectedUsers();
    if (selected.length === 0) {
      showError('Please select at least one user to unfollow.');
      return;
    }
    confirmCount.textContent = selected.length;
    confirmModal.classList.remove('hidden');
  });

  // Cancel unfollow
  cancelBtn.addEventListener('click', () => {
    confirmModal.classList.add('hidden');
  });

  // Confirm unfollow
  confirmBtn.addEventListener('click', async () => {
    confirmModal.classList.add('hidden');
    await performUnfollow();
  });

  // Listen for progress updates from content script
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.type === 'progress') {
      updateProgress(message.current, message.total, message.phase);
    }
    if (message.type === 'status') {
      status.textContent = message.text;
    }
    if (message.type === 'unfollowProgress') {
      status.textContent = `Unfollowing: ${message.current}/${message.total} - @${message.username}`;
      progress.style.width = `${(message.current / message.total) * 100}%`;
      progressText.textContent = `${message.current}/${message.total}`;
    }
    if (message.type === 'unfollowComplete') {
      markAsUnfollowed(message.userId);
    }
  });

  function updateProgress(current, total, phase) {
    const percentage = total > 0 ? Math.round((current / total) * 100) : 0;
    progress.style.width = `${percentage}%`;
    progressText.textContent = `${phase}: ${current}/${total}`;
    status.textContent = `Fetching ${phase.toLowerCase()}...`;
  }

  function displayResults(data) {
    const { followers, following, nonFollowers } = data;

    // Update stats
    document.getElementById('followingCount').textContent = following.length;
    document.getElementById('followersCount').textContent = followers.length;
    document.getElementById('nonFollowersCount').textContent = nonFollowers.length;
    stats.classList.remove('hidden');

    // Update status
    status.textContent = `Found ${nonFollowers.length} users who don't follow you back`;

    // Reset selection
    selectAll.checked = false;
    updateSelectedCount();

    // Display non-followers list
    userList.innerHTML = '';
    
    if (nonFollowers.length === 0) {
      userList.innerHTML = '<p style="text-align: center; padding: 20px; color: #8e8e8e;">Everyone you follow follows you back! 🎉</p>';
      document.getElementById('selectionControls').classList.add('hidden');
      unfollowBtn.classList.add('hidden');
    } else {
      document.getElementById('selectionControls').classList.remove('hidden');
      
      nonFollowers.forEach(user => {
        const userItem = document.createElement('div');
        userItem.className = 'user-item';
        userItem.dataset.userId = user.id;
        userItem.dataset.username = user.username;
        userItem.innerHTML = `
          <input type="checkbox" class="checkbox user-checkbox" data-user-id="${user.id}" data-username="${user.username}">
          <img src="${user.profile_pic_url || 'data:image/svg+xml,<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"40\" height=\"40\"><rect fill=\"%23ddd\" width=\"40\" height=\"40\"/></svg>'}" 
               class="user-avatar" 
               alt="${user.username}"
               onerror="this.src='data:image/svg+xml,<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"40\" height=\"40\"><rect fill=\"%23ddd\" width=\"40\" height=\"40\"/></svg>'">
          <div class="user-info">
            <a href="https://instagram.com/${user.username}" target="_blank" class="username">@${user.username}</a>
            <div class="full-name">${user.full_name || ''}</div>
          </div>
        `;
        userList.appendChild(userItem);

        // Add checkbox change listener
        const checkbox = userItem.querySelector('.user-checkbox');
        checkbox.addEventListener('change', updateSelectedCount);
      });
    }

    results.classList.remove('hidden');
  }

  function updateSelectedCount() {
    const checkboxes = document.querySelectorAll('.user-checkbox:not(:disabled)');
    const checkedBoxes = document.querySelectorAll('.user-checkbox:checked:not(:disabled)');
    const count = checkedBoxes.length;
    
    selectedCount.textContent = `${count} selected`;
    unfollowCount.textContent = count;
    
    if (count > 0) {
      unfollowBtn.classList.remove('hidden');
    } else {
      unfollowBtn.classList.add('hidden');
    }

    // Update select all checkbox state
    if (checkboxes.length > 0) {
      selectAll.checked = checkedBoxes.length === checkboxes.length;
      selectAll.indeterminate = checkedBoxes.length > 0 && checkedBoxes.length < checkboxes.length;
    }
  }

  function getSelectedUsers() {
    const checkedBoxes = document.querySelectorAll('.user-checkbox:checked:not(:disabled)');
    return Array.from(checkedBoxes).map(cb => ({
      id: cb.dataset.userId,
      username: cb.dataset.username
    }));
  }

  async function performUnfollow() {
    const selectedUsers = getSelectedUsers();
    
    if (selectedUsers.length === 0) return;

    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    
    // Disable UI during unfollow
    fetchBtn.disabled = true;
    unfollowBtn.disabled = true;
    unfollowBtn.textContent = 'Unfollowing...';
    progressContainer.classList.remove('hidden');
    progress.style.width = '0%';
    
    // Disable all checkboxes
    document.querySelectorAll('.user-checkbox').forEach(cb => cb.disabled = true);

    try {
      const response = await chrome.tabs.sendMessage(tab.id, { 
        action: 'unfollowUsers',
        users: selectedUsers
      });

      if (response && response.error) {
        showError(response.error);
      } else if (response && response.success) {
        const { unfollowed, failed } = response;
        
        // Update UI for unfollowed users
        unfollowed.forEach(userId => {
          markAsUnfollowed(userId);
        });

        // Update stats
        const currentFollowing = parseInt(document.getElementById('followingCount').textContent);
        document.getElementById('followingCount').textContent = currentFollowing - unfollowed.length;
        
        const currentNonFollowers = parseInt(document.getElementById('nonFollowersCount').textContent);
        document.getElementById('nonFollowersCount').textContent = currentNonFollowers - unfollowed.length;

        if (failed.length > 0) {
          status.textContent = `Unfollowed ${unfollowed.length} users. ${failed.length} failed.`;
        } else {
          status.textContent = `Successfully unfollowed ${unfollowed.length} users! ✅`;
        }
      }
    } catch (err) {
      console.error('Error during unfollow:', err);
      showError('Error during unfollow. Please try again.');
    } finally {
      fetchBtn.disabled = false;
      unfollowBtn.disabled = false;
      unfollowBtn.textContent = `🚫 Unfollow Selected (${document.querySelectorAll('.user-checkbox:checked:not(:disabled)').length})`;
      progressContainer.classList.add('hidden');
      
      // Re-enable non-unfollowed checkboxes
      document.querySelectorAll('.user-checkbox').forEach(cb => {
        if (!cb.closest('.user-item').classList.contains('unfollowed')) {
          cb.disabled = false;
        }
      });
      
      updateSelectedCount();
    }
  }

  function markAsUnfollowed(userId) {
    const userItem = document.querySelector(`.user-item[data-user-id="${userId}"]`);
    if (userItem) {
      userItem.classList.add('unfollowed');
      const checkbox = userItem.querySelector('.user-checkbox');
      checkbox.checked = false;
      checkbox.disabled = true;
      
      // Add unfollowed badge
      if (!userItem.querySelector('.unfollowed-badge')) {
        const badge = document.createElement('span');
        badge.className = 'unfollowed-badge';
        badge.textContent = 'Unfollowed';
        userItem.querySelector('.user-info').appendChild(badge);
      }
    }
    unfollowedUsers.add(userId);
  }


  // Save historical data
async function saveHistoricalData(data) {
  const today = new Date().toISOString().split('T')[0];
  
  // Get existing history
  const result = await chrome.storage.local.get(['followerHistory']);
  const history = result.followerHistory || {};
  
  // Save today's data
  history[today] = {
    followers: data.followers.length,
    following: data.following.length,
    nonFollowers: data.nonFollowers.length,
    timestamp: Date.now()
  };
  
  // Keep only last 30 days
  const dates = Object.keys(history).sort().slice(-30);
  const trimmedHistory = {};
  dates.forEach(date => {
    trimmedHistory[date] = history[date];
  });
  
  await chrome.storage.local.set({ followerHistory: trimmedHistory });
  
  return trimmedHistory;
}

// Filter functionality
let allNonFollowers = [];

function initializeFilters() {
  const searchFilter = document.getElementById('searchFilter');
  const accountTypeFilter = document.getElementById('accountTypeFilter');
  const followerCountFilter = document.getElementById('followerCountFilter');
  const sortFilter = document.getElementById('sortFilter');
  
  searchFilter.addEventListener('input', applyFilters);
  accountTypeFilter.addEventListener('change', applyFilters);
  followerCountFilter.addEventListener('change', applyFilters);
  sortFilter.addEventListener('change', applyFilters);
}

function applyFilters() {
  const searchTerm = document.getElementById('searchFilter').value.toLowerCase();
  const accountType = document.getElementById('accountTypeFilter').value;
  const followerRange = document.getElementById('followerCountFilter').value;
  const sortBy = document.getElementById('sortFilter').value;
  
  let filtered = [...allNonFollowers];
  
  // Search filter
  if (searchTerm) {
    filtered = filtered.filter(user => 
      user.username.toLowerCase().includes(searchTerm) ||
      (user.full_name || '').toLowerCase().includes(searchTerm)
    );
  }
  
  // Account type filter
  if (accountType !== 'all') {
    filtered = filtered.filter(user => {
      if (accountType === 'verified') return user.is_verified;
      if (accountType === 'business') return user.is_business;
      if (accountType === 'personal') return !user.is_business;
      return true;
    });
  }
  
  // Follower count filter
  if (followerRange !== 'all') {
    filtered = filtered.filter(user => {
      const count = user.follower_count || 0;
      switch (followerRange) {
        case '0-1000': return count < 1000;
        case '1000-10000': return count >= 1000 && count < 10000;
        case '10000-100000': return count >= 10000 && count < 100000;
        case '100000+': return count >= 100000;
        default: return true;
      }
    });
  }
  
  // Sort
  filtered.sort((a, b) => {
    switch (sortBy) {
      case 'username': return a.username.localeCompare(b.username);
      case 'username-desc': return b.username.localeCompare(a.username);
      case 'followers-high': return (b.follower_count || 0) - (a.follower_count || 0);
      case 'followers-low': return (a.follower_count || 0) - (b.follower_count || 0);
      default: return 0;
    }
  });
  
  renderUserList(filtered);
  updateSelectedCount();
}

function renderUserList(users) {
  const userList = document.getElementById('userList');
  userList.innerHTML = '';
  
  if (users.length === 0) {
    userList.innerHTML = '<p style="text-align: center; padding: 20px; color: #8e8e8e;">No users match your filters</p>';
    return;
  }
  
  users.forEach(user => {
    const isUnfollowed = unfollowedUsers.has(user.id);
    const userItem = document.createElement('div');
    userItem.className = `user-item ${isUnfollowed ? 'unfollowed' : ''}`;
    userItem.dataset.userId = user.id;
    userItem.dataset.username = user.username;
    userItem.innerHTML = `
      <input type="checkbox" class="checkbox user-checkbox" 
             data-user-id="${user.id}" 
             data-username="${user.username}"
             ${isUnfollowed ? 'disabled' : ''}>
      <img src="${user.profile_pic_url || ''}" class="user-avatar" alt="${user.username}">
      <div class="user-info">
        <a href="https://instagram.com/${user.username}" target="_blank" class="username">
          @${user.username} ${user.is_verified ? '✓' : ''}
        </a>
        <div class="full-name">${user.full_name || ''}</div>
        ${user.follower_count ? `<div class="follower-count">${formatNumber(user.follower_count)} followers</div>` : ''}
      </div>
      ${isUnfollowed ? '<span class="unfollowed-badge">Unfollowed</span>' : ''}
    `;
    userList.appendChild(userItem);
    
    const checkbox = userItem.querySelector('.user-checkbox');
    checkbox.addEventListener('change', updateSelectedCount);
  });
}

function formatNumber(num) {
  if (num >= 1000000) return (num / 1000000).toFixed(1) + 'M';
  if (num >= 1000) return (num / 1000).toFixed(1) + 'K';
  return num.toString();
}

document.getElementById('exportBtn').addEventListener('click', () => {
  exportToCSV(allNonFollowers);
});

function exportToCSV(users) {
  if (users.length === 0) {
    showError('No data to export');
    return;
  }
  
  // Create CSV content
  const headers = ['Username', 'Full Name', 'Profile URL', 'Followers', 'Verified', 'Business'];
  const rows = users.map(user => [
    user.username,
    user.full_name || '',
    `https://instagram.com/${user.username}`,
    user.follower_count || 'N/A',
    user.is_verified ? 'Yes' : 'No',
    user.is_business ? 'Yes' : 'No'
  ]);
  
  const csvContent = [
    headers.join(','),
    ...rows.map(row => row.map(cell => `"${cell}"`).join(','))
  ].join('\n');
  
  // Download file
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `instagram-non-followers-${new Date().toISOString().split('T')[0]}.csv`;
  link.click();
  URL.revokeObjectURL(url);
  
  status.textContent = 'CSV exported successfully!';
}
// Display growth chart
function displayGrowthStats(history) {
  const dates = Object.keys(history).sort();
  
  if (dates.length < 2) {
    return { message: 'Check back tomorrow for growth stats!' };
  }
  
  const oldest = history[dates[0]];
  const newest = history[dates[dates.length - 1]];
  
  return {
    followerChange: newest.followers - oldest.followers,
    followingChange: newest.following - oldest.following,
    periodDays: dates.length,
    dailyAvgGrowth: ((newest.followers - oldest.followers) / dates.length).toFixed(1)
  };
}
  function showError(message) {
    error.textContent = message;
    error.classList.remove('hidden');
    status.textContent = 'Error occurred';
    progressContainer.classList.add('hidden');
    fetchBtn.disabled = false;
    fetchBtn.textContent = 'Find Non-Followers';
    unfollowBtn.disabled = false;
  }
});
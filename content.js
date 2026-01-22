// Content script that runs on Instagram pages

// Listen for messages from popup
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'fetchData') {
    fetchInstagramData()
      .then(data => sendResponse(data))
      .catch(err => {
        console.error('Error in fetchInstagramData:', err);
        sendResponse({ error: err.message });
      });
    return true; // Required for async response
  }
  
  if (request.action === 'unfollowUsers') {
    unfollowUsers(request.users)
      .then(result => sendResponse(result))
      .catch(err => {
        console.error('Error in unfollowUsers:', err);
        sendResponse({ error: err.message });
      });
    return true; // Required for async response
  }
});

async function fetchInstagramData() {
  sendStatus('Getting your profile information...');
  
  // Get the current user info
  const userInfo = await getCurrentUserInfo();
  
  if (!userInfo || !userInfo.id) {
    throw new Error('Could not get your profile info. Please make sure you are logged into Instagram.');
  }

  const userId = userInfo.id;
  const username = userInfo.username;
  
  sendStatus(`Found profile: @${username}`);

  // Fetch followers and following
  sendStatus('Fetching your following list...');
  const following = await fetchAllUsers(userId, 'following');
  
  sendStatus('Fetching your followers list...');
  const followers = await fetchAllUsers(userId, 'followers');

  // Find non-followers (people you follow who don't follow you back)
  const followerUsernames = new Set(followers.map(f => f.username.toLowerCase()));
  const nonFollowers = following.filter(user => !followerUsernames.has(user.username.toLowerCase()));

  // Sort non-followers alphabetically
  nonFollowers.sort((a, b) => a.username.localeCompare(b.username));

  return {
    followers,
    following,
    nonFollowers
  };
}

async function getCurrentUserInfo() {
  try {
    // Method 1: Try to get from cookies first
    const cookies = document.cookie;
    const dsUserIdMatch = cookies.match(/ds_user_id=(\d+)/);
    
    if (dsUserIdMatch) {
      const userId = dsUserIdMatch[1];
      const username = await getLoggedInUsername();
      if (username) {
        return { id: userId, username: username };
      }
    }
  } catch (e) {
    console.log('Cookie method failed:', e);
  }

  try {
    // Method 2: Try to get from the web profile API
    const username = await getLoggedInUsername();
    if (username) {
      const response = await fetch(`https://www.instagram.com/api/v1/users/web_profile_info/?username=${username}`, {
        headers: {
          'x-ig-app-id': '936619743392459',
          'x-requested-with': 'XMLHttpRequest',
        },
        credentials: 'include'
      });

      if (response.ok) {
        const data = await response.json();
        if (data.data?.user) {
          return {
            id: data.data.user.id,
            username: data.data.user.username
          };
        }
      }
    }
  } catch (e) {
    console.log('API method failed:', e);
  }

  // Method 3: Extract from page HTML
  try {
    const scripts = document.querySelectorAll('script');
    for (const script of scripts) {
      const text = script.textContent || '';
      
      const viewerMatch = text.match(/"viewer":\s*{\s*"id":\s*"(\d+)"[^}]*"username":\s*"([^"]+)"/);
      if (viewerMatch) {
        return { id: viewerMatch[1], username: viewerMatch[2] };
      }

      const userMatch = text.match(/"viewerId":\s*"(\d+)"/);
      const usernameMatch = text.match(/"username":\s*"([^"]+)"/);
      if (userMatch && usernameMatch) {
        return { id: userMatch[1], username: usernameMatch[1] };
      }
    }
  } catch (e) {
    console.log('Script parsing failed:', e);
  }

  throw new Error('Could not get user info. Please refresh the page and try again.');
}

async function getLoggedInUsername() {
  // Method 1: Look for profile link in the sidebar/navigation
  const profileLinks = document.querySelectorAll('a[href^="/"]');
  for (const link of profileLinks) {
    const href = link.getAttribute('href');
    const ariaLabel = link.getAttribute('aria-label')?.toLowerCase() || '';
    
    if (ariaLabel.includes('profile')) {
      const match = href.match(/^\/([a-zA-Z0-9._]+)\/?$/);
      if (match && !['explore', 'reels', 'direct', 'accounts', 'p', 'stories'].includes(match[1])) {
        return match[1];
      }
    }
  }

  // Method 2: Look in the page scripts
  const scripts = document.querySelectorAll('script');
  for (const script of scripts) {
    const text = script.textContent || '';
    const match = text.match(/"username":\s*"([a-zA-Z0-9._]+)"/);
    if (match) {
      return match[1];
    }
  }

  // Method 3: Parse from URL if on profile page
  const urlMatch = window.location.pathname.match(/^\/([a-zA-Z0-9._]+)\/?$/);
  if (urlMatch && !['explore', 'reels', 'direct', 'accounts', 'p', 'stories'].includes(urlMatch[1])) {
    return urlMatch[1];
  }

  return null;
}

async function fetchAllUsers(userId, type) {
  const users = [];
  let hasNext = true;
  let endCursor = null;
  const isFollowers = type === 'followers';
  
  const queryHash = isFollowers 
    ? 'c76146de99bb02f6415203be841dd25a'
    : 'd04b0a864b4b54837c0d870b0e77e076';

  let count = 0;
  const batchSize = 50;

  while (hasNext) {
    try {
      const variables = {
        id: userId,
        include_reel: false,
        fetch_mutual: false,
        first: batchSize
      };

      if (endCursor) {
        variables.after = endCursor;
      }

      const url = `https://www.instagram.com/graphql/query/?query_hash=${queryHash}&variables=${encodeURIComponent(JSON.stringify(variables))}`;

      const response = await fetch(url, {
        headers: {
          'x-ig-app-id': '936619743392459',
          'x-requested-with': 'XMLHttpRequest',
        },
        credentials: 'include'
      });

      if (!response.ok) {
        if (response.status === 429) {
          sendStatus('Rate limited. Waiting 30 seconds...');
          await sleep(30000);
          continue;
        }
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const data = await response.json();
      
      const edgeKey = isFollowers ? 'edge_followed_by' : 'edge_follow';
      const connection = data?.data?.user?.[edgeKey];

      if (!connection) {
        console.error('Unexpected response structure:', data);
        break;
      }

      const edges = connection.edges || [];
      
      for (const edge of edges) {
        const node = edge.node;
        users.push({
          id: node.id,
          username: node.username,
          full_name: node.full_name || '',
          profile_pic_url: node.profile_pic_url || ''
        });
      }

      count += edges.length;
      
      sendProgress(count, connection.count || count, isFollowers ? 'Followers' : 'Following');

      hasNext = connection.page_info?.has_next_page || false;
      endCursor = connection.page_info?.end_cursor || null;

      if (hasNext) {
        await sleep(1000 + Math.random() * 1000);
      }

    } catch (error) {
      console.error(`Error fetching ${type}:`, error);
      
      if (users.length > 0) {
        sendStatus(`Warning: Could only fetch ${users.length} ${type}. Instagram may be rate limiting.`);
        break;
      }
      
      throw new Error(`Failed to fetch ${type}: ${error.message}`);
    }
  }

  return users;
}

// ==================== UNFOLLOW FUNCTIONALITY ====================

async function unfollowUsers(users) {
  const unfollowed = [];
  const failed = [];
  
  // Get CSRF token
  const csrfToken = getCsrfToken();
  
  if (!csrfToken) {
    throw new Error('Could not get CSRF token. Please refresh the page and try again.');
  }

  sendStatus(`Starting to unfollow ${users.length} users...`);

  for (let i = 0; i < users.length; i++) {
    const user = users[i];
    
    try {
      // Send progress update
      chrome.runtime.sendMessage({
        type: 'unfollowProgress',
        current: i + 1,
        total: users.length,
        username: user.username
      }).catch(() => {});

      const success = await unfollowUser(user.id, csrfToken);
      
      if (success) {
        unfollowed.push(user.id);
        
        // Notify popup that this user was unfollowed
        chrome.runtime.sendMessage({
          type: 'unfollowComplete',
          userId: user.id
        }).catch(() => {});
        
        console.log(`Unfollowed @${user.username}`);
      } else {
        failed.push(user.id);
        console.log(`Failed to unfollow @${user.username}`);
      }
      
      // Add delay between unfollows to avoid rate limiting
      // Instagram is strict about this, so we use longer delays
      if (i < users.length - 1) {
        const delay = getRandomDelay(2000, 5000); // 2-5 seconds
        await sleep(delay);
      }
      
    } catch (error) {
      console.error(`Error unfollowing @${user.username}:`, error);
      failed.push(user.id);
      
      // If we get rate limited, wait longer
      if (error.message.includes('429') || error.message.includes('rate')) {
        sendStatus('Rate limited. Waiting 60 seconds...');
        await sleep(60000);
      }
    }
  }

  return {
    success: true,
    unfollowed,
    failed
  };
}

async function unfollowUser(userId, csrfToken) {
  try {
    const response = await fetch(`https://www.instagram.com/api/v1/friendships/destroy/${userId}/`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'X-CSRFToken': csrfToken,
        'X-IG-App-ID': '936619743392459',
        'X-Requested-With': 'XMLHttpRequest',
        'X-Instagram-AJAX': '1',
      },
      credentials: 'include',
      body: `user_id=${userId}`
    });

    if (response.status === 429) {
      throw new Error('Rate limited (429)');
    }

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const data = await response.json();
    
    // Check if unfollow was successful
    return data.status === 'ok' || data.friendship_status?.following === false;
    
  } catch (error) {
    console.error('Unfollow error:', error);
    throw error;
  }
}

// Ghost Followers Detection
async function detectGhostFollowers(userId) {
  sendStatus('Analyzing engagement patterns...');
  
  // Get recent posts
  const posts = await fetchRecentPosts(userId, 12);
  
  // Get followers
  const followers = await fetchAllUsers(userId, 'followers');
  
  // Analyze who liked/commented on posts
  const engagers = new Set();
  
  for (const post of posts) {
    const likers = await fetchPostLikers(post.id);
    likers.forEach(liker => engagers.add(liker.id));
  }
  
  // Ghost followers = followers who never engaged
  const ghostFollowers = followers.filter(f => !engagers.has(f.id));
  
  return {
    totalFollowers: followers.length,
    activeFollowers: engagers.size,
    ghostFollowers: ghostFollowers,
    ghostPercentage: ((ghostFollowers.length / followers.length) * 100).toFixed(1)
  };
}

async function fetchRecentPosts(userId, count = 12) {
  const response = await fetch(
    `https://www.instagram.com/graphql/query/?query_hash=e769aa130647d2571c8c7f7a7f5f8e8f&variables=${encodeURIComponent(JSON.stringify({
      id: userId,
      first: count
    }))}`,
    {
      headers: {
        'x-ig-app-id': '936619743392459',
        'x-requested-with': 'XMLHttpRequest',
      },
      credentials: 'include'
    }
  );
  
  const data = await response.json();
  return data?.data?.user?.edge_owner_to_timeline_media?.edges?.map(e => ({
    id: e.node.id,
    shortcode: e.node.shortcode
  })) || [];
}

async function fetchPostLikers(postId) {
  const response = await fetch(
    `https://www.instagram.com/graphql/query/?query_hash=d5d763b1e2acf209d62d22d184488e57&variables=${encodeURIComponent(JSON.stringify({
      shortcode: postId,
      first: 50
    }))}`,
    {
      headers: {
        'x-ig-app-id': '936619743392459',
        'x-requested-with': 'XMLHttpRequest',
      },
      credentials: 'include'
    }
  );
  
  const data = await response.json();
  return data?.data?.shortcode_media?.edge_liked_by?.edges?.map(e => e.node) || [];
}
function getCsrfToken() {
  // Try to get from cookie
  const cookies = document.cookie;
  const csrfMatch = cookies.match(/csrftoken=([^;]+)/);
  if (csrfMatch) {
    return csrfMatch[1];
  }
  
  // Try to get from meta tag
  const metaTag = document.querySelector('meta[name="csrf-token"]');
  if (metaTag) {
    return metaTag.getAttribute('content');
  }
  
  return null;
}

function getRandomDelay(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function sendProgress(current, total, phase) {
  chrome.runtime.sendMessage({
    type: 'progress',
    current: current,
    total: total,
    phase: phase
  }).catch(() => {});
}

function sendStatus(text) {
  chrome.runtime.sendMessage({
    type: 'status',
    text: text
  }).catch(() => {});
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

console.log('Instagram Non-Followers extension loaded (with unfollow feature)');
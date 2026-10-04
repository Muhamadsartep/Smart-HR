const API_BASE = 'http://localhost:1414/api';
let cookieStr = '';
let csrfToken = '';
let authToken = '';

async function fetchWithAuth(url, options = {}) {
  const headers = new Headers(options.headers || {});
  if (cookieStr) headers.set('cookie', cookieStr);
  if (csrfToken) headers.set('x-csrf-token', csrfToken);
  if (authToken) headers.set('authorization', `Bearer ${authToken}`);
  headers.set('content-type', 'application/json');

  const res = await fetch(`${API_BASE}${url}`, {
    ...options,
    headers,
  });

  // Collect cookies to maintain session and CSRF persistence
  const setCookies = res.headers.getSetCookie();
  if (setCookies && setCookies.length > 0) {
    const parsedCookies = setCookies.map(c => c.split(';')[0]);
    cookieStr = parsedCookies.join('; ');
  }

  return res;
}

async function runTests() {
  console.log('🚀 Starting API QA Tests...\n');
  try {
    console.log('1. Getting CSRF token...');
    let res = await fetchWithAuth('/csrf-token');
    let data = await res.json();
    csrfToken = data.csrfToken;
    console.log('   ✅ CSRF Token acquired.\n');

    console.log('2. Authenticating via POST /auth/login...');
    res = await fetchWithAuth('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'admin@admin.com', password: 'admin123' })
    });
    data = await res.json();
    if (!res.ok) throw new Error(`Login failed [${res.status}]: ${JSON.stringify(data)}`);
    if (data.requirePasswordChange || data.requires2Fa) {
      throw new Error(`Login requires further steps (password change or 2FA).`);
    }
    authToken = data.token;
    console.log('   ✅ Authentication successful.\n');

    console.log('3. Creating a new Department...');
    const deptCode = 'QA' + Date.now().toString().slice(-4);
    res = await fetchWithAuth('/departments', {
      method: 'POST',
      body: JSON.stringify({ name: `QA Department ${deptCode}`, code: deptCode })
    });
    data = await res.json();
    if (!res.ok) throw new Error(`Create Department failed [${res.status}]: ${JSON.stringify(data)}`);
    console.log(`   ✅ Department created: ${data.id}`);
    const deptId = data.id;

    console.log('   Fetching the created Department...');
    res = await fetchWithAuth(`/departments/${deptId}`);
    data = await res.json();
    if (!res.ok) throw new Error(`Fetch Department failed [${res.status}]: ${JSON.stringify(data)}`);
    console.log('   ✅ Department fetched successfully.\n');

    console.log('4. Creating a new ShiftType...');
    const shiftName = 'QASHIFT_' + Date.now().toString().slice(-4);
    res = await fetchWithAuth('/shift-types', {
      method: 'POST',
      body: JSON.stringify({ name: shiftName, label: 'QA Shift', startTime: '09:00', endTime: '17:00' })
    });
    data = await res.json();
    if (!res.ok) throw new Error(`Create ShiftType failed [${res.status}]: ${JSON.stringify(data)}`);
    console.log(`   ✅ ShiftType created: ${data.id}`);

    console.log('   Fetching ShiftTypes...');
    res = await fetchWithAuth(`/shift-types`);
    data = await res.json();
    if (!res.ok) throw new Error(`Fetch ShiftTypes failed [${res.status}]: ${JSON.stringify(data)}`);
    console.log('   ✅ ShiftTypes fetched successfully.\n');

    console.log('5. Attempting to create a dummy Employee...');
    res = await fetchWithAuth('/employees', {
      method: 'POST',
      body: JSON.stringify({
        firstName: 'QA',
        lastName: 'Tester',
        email: `qa_${Date.now()}@gmc.com`,
        departmentId: deptId,
        joiningDate: new Date().toISOString(),
        jobTitle: 'Automation Engineer',
        status: 'ACTIVE'
      })
    });
    data = await res.json();
    if (!res.ok) throw new Error(`Create Employee failed [${res.status}]: ${JSON.stringify(data)}`);
    console.log(`   ✅ Employee created: ${data.id}`);

    console.log('6. Fetching the Employees list...');
    res = await fetchWithAuth('/employees');
    data = await res.json();
    if (!res.ok) throw new Error(`Fetch Employees failed [${res.status}]: ${JSON.stringify(data)}`);
    const count = data.data ? data.data.length : data.length;
    console.log(`   ✅ Employees fetched successfully. Count: ${count}\n`);

    console.log('🎉 All tests passed successfully! No tenantId errors encountered.');
  } catch (error) {
    console.error('\n❌ TEST FAILED!');
    console.error(error.message);
    process.exit(1);
  }
}

runTests();

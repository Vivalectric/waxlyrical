-- Export every sign-up as XML. Run in Supabase > SQL Editor (only you, the project owner, can).
-- Emails are kept in Supabase's private auth.users table. They are NOT in the GitHub repo and
-- players can't read them: the site's public key has no access to auth.users.
select xmlelement(name signups,
  xmlagg(xmlelement(name user,
    xmlelement(name username, p.username),
    xmlelement(name email, u.email),
    xmlelement(name signed_up, u.created_at)
  ) order by u.created_at)
)::text as xml
from auth.users u
left join public.profiles p on p.id = u.id;
